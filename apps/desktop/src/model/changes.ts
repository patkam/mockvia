import type { LogEntry } from "@mockvia/engine";
import {
  type ConditionValue,
  fieldsFromJson,
  type Method,
  type MockFile,
  type MockResponse,
  methods,
  scalarText,
} from "@mockvia/schema";
import type { CurlRequest } from "./curl.js";
import {
  type MatcherDraft,
  type MockDraft,
  matcherDraft,
  mockDraft,
  type ResponseDraft,
  responseDraft,
  withBodyMode,
} from "./draft.js";
import { readJson } from "./json-text.js";
import { isNamed, type Row, rowsOf, splitUrl } from "./rows.js";

export interface TestRequest {
  method: string;
  url: string;
  headers: Row[];
  body: string;
}

export const templateNames = [
  "ok",
  "empty",
  "not-found",
  "unauthorized",
  "server-error",
  "slow",
] as const;
export type TemplateName = (typeof templateNames)[number];

export const responseTemplates: Readonly<Record<TemplateName, MockResponse>> = {
  ok: { status: 200, body: {} },
  empty: { status: 200, body: [] },
  "not-found": { status: 404, body: { message: "not found" } },
  unauthorized: { status: 401, body: { message: "unauthorized" } },
  "server-error": { status: 500, body: { message: "server error" } },
  slow: { status: 200, body: {}, delayMs: 5000 },
};

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function freeId(wanted: string, taken: readonly string[]): string {
  if (!taken.includes(wanted)) return wanted;
  let count = 2;
  while (taken.includes(`${wanted}-${count}`)) count += 1;
  return `${wanted}-${count}`;
}

export function autoId(
  { method, url }: Pick<MockDraft, "method" | "url">,
  taken: readonly string[],
): string {
  const words = [method === "ANY" ? "" : method, url.replace(/\\./g, "-")];
  return freeId(slug(words.join("-")) || "mock", taken);
}

export function newMock(taken: readonly string[]): MockDraft {
  const { base: _base, ...draft } = mockDraft({
    id: "mock",
    method: "GET",
    url: "/",
    default: "ok",
    responses: { ok: responseTemplates.ok },
  });
  return {
    ...draft,
    base: undefined,
    autoId: true,
    id: autoId(draft, taken),
  };
}

export function copyOf(file: MockFile, taken: readonly string[]): MockDraft {
  return {
    ...mockDraft({ ...file, id: freeId(`${file.id}-copy`, taken) }),
    base: undefined,
  };
}

export function withResponse(
  draft: MockDraft,
  id: string,
  file: MockResponse,
): { draft: MockDraft; response: ResponseDraft } {
  const taken = draft.responses.map((response) => response.id);
  const response = responseDraft(freeId(id, taken), file);
  return {
    draft: {
      ...draft,
      fallback: draft.responses.length === 0 ? response.key : draft.fallback,
      responses: [...draft.responses, response],
    },
    response,
  };
}

export function withoutResponse(draft: MockDraft, key: number): MockDraft {
  return {
    ...draft,
    fallback: draft.fallback === key ? undefined : draft.fallback,
    responses: draft.responses.filter((response) => response.key !== key),
    matchers: draft.matchers.map((matcher) =>
      matcher.response === key ? { ...matcher, response: undefined } : matcher,
    ),
  };
}

export function withMatcher(
  draft: MockDraft,
  copied?: MatcherDraft,
): { draft: MockDraft; matcher: MatcherDraft } {
  const taken = draft.matchers.map(({ id }) => id);
  const id = copied
    ? freeId(`${copied.id}-copy`, taken)
    : freeId(`matcher-${taken.length + 1}`, taken);
  const { key } = matcherDraft({ id });
  const matcher = { ...(copied ?? matcherDraft({ id })), id, key };
  return {
    draft: { ...draft, matchers: [...draft.matchers, matcher] },
    matcher,
  };
}

export function moved<Item>(
  items: readonly Item[],
  from: number,
  to: number,
): Item[] {
  const rest = items.filter((_, index) => index !== from);
  const target = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, target), items[from] as Item, ...rest.slice(target)];
}

const hiddenValue: typeof import("@mockvia/engine").hiddenValue = "***";

const knownMethod = (name: string): Method =>
  methods.find((method) => method === name.toUpperCase()) ?? "ANY";

const ignoredHeaders =
  /^(host|connection|content-length|accept|accept-.*|content-type|user-agent|origin|referer|cache-control|pragma|cookie|sec-.*|dnt|priority|postman-token|if-.*|upgrade-.*)$/i;

function bodyConditions(
  body: string,
  type: string,
): Record<string, ConditionValue> {
  if (/x-www-form-urlencoded/i.test(type)) {
    return Object.fromEntries(
      [...new URLSearchParams(body)].filter(([name]) => name !== ""),
    );
  }
  const read = readJson(body);
  return read.ok && !read.lossy ? fieldsFromJson(read.value).fields : {};
}

export function matcherOf(
  { url, headers, body }: CurlRequest,
  id: string,
): MatcherDraft {
  const type =
    headers.find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? "";
  const isForm = /x-www-form-urlencoded/i.test(type);
  const useful = headers.filter(
    ([name, value]) => !ignoredHeaders.test(name) && value !== "",
  );
  const conditions = bodyConditions(body, type);
  const fields = rowsOf(conditions);
  const matcher = matcherDraft({ id });
  return withBodyMode(
    {
      ...matcher,
      query: splitUrl(url).query,
      headers: rowsOf({}, Object.fromEntries(useful)),
      fields,
    },
    fields.length === 0 ? "none" : isForm ? "form" : "json",
  );
}

const hasConditions = (matcher: MatcherDraft) =>
  matcher.query.length > 0 || matcher.fields.length > 0;

export function mockOf(
  request: CurlRequest,
  taken: readonly string[],
  response: MockResponse = responseTemplates.ok,
): MockDraft {
  const { path } = splitUrl(request.url);
  const draft = mockDraft({
    id: "mock",
    method: knownMethod(request.method),
    url: path,
    default: "ok",
    responses: { ok: response },
  });
  const matcher = matcherOf(request, "matcher-1");
  return {
    ...draft,
    base: undefined,
    autoId: true,
    id: autoId(draft, taken),
    matchers: hasConditions(matcher)
      ? [{ ...matcher, response: draft.responses[0]?.key }]
      : [],
  };
}

export function requestOf(entry: LogEntry): CurlRequest {
  return {
    method: entry.method,
    url: entry.url,
    headers: entry.headers
      .filter(({ value }) => value !== hiddenValue)
      .map(({ name, value }) => [name, value]),
    body: entry.body.truncated ? "" : entry.body.text,
  };
}

export function testRequestOf(request: CurlRequest): TestRequest {
  const { path, query } = splitUrl(request.url);
  const search = new URLSearchParams(
    query.map(({ name, value }) => [name, value]),
  );
  return {
    method: request.method,
    url: search.size > 0 ? `${path}?${search}` : path,
    headers: rowsOf(Object.fromEntries(request.headers)),
    body: request.body,
  };
}

const sampleOf = (row: Row) => (row.kind === "is" ? row.value : "x");

function sampleJson(fields: readonly Row[]): string {
  const shape = matcherDraft({
    id: "x",
    body: {
      fields: Object.fromEntries(
        fields.map((row) => [
          row.name,
          row.kind === "is" &&
          row.original !== undefined &&
          scalarText(row.original) === row.value
            ? row.original
            : sampleOf(row),
        ]),
      ),
    },
  });
  return shape.json;
}

export function samplePath({
  isRegex,
  url,
}: Pick<MockDraft, "isRegex" | "url">): string {
  if (isRegex) return "/";
  return url.replace(/:[^/]+/g, "1").replace(/\*$/, "x");
}

export function sampleRequest(
  draft: MockDraft,
  matcher?: MatcherDraft,
): TestRequest {
  const used = (rows: readonly Row[] = []) =>
    rows.filter((row) => row.on && isNamed(row) && row.kind !== "missing");
  const query = new URLSearchParams(
    used(matcher?.query).map((row) => [row.name, sampleOf(row)]),
  );
  const mode = matcher?.bodyMode ?? "none";
  const fields =
    mode === "none" || mode === "regex" ? [] : used(matcher?.fields);
  const isForm = mode === "form";
  const type: Record<string, string> = isForm
    ? { "Content-Type": "application/x-www-form-urlencoded" }
    : {};
  const headers = rowsOf({
    ...Object.fromEntries(
      used(matcher?.headers).map((row) => [row.name, sampleOf(row)]),
    ),
    ...type,
  });
  const form = new URLSearchParams(
    fields.map((row) => [row.name, sampleOf(row)]),
  );
  return {
    method: draft.method === "ANY" ? "GET" : draft.method,
    url: `${samplePath(draft)}${query.size > 0 ? `?${query}` : ""}`,
    headers,
    body:
      fields.length === 0 ? "" : isForm ? form.toString() : sampleJson(fields),
  };
}
