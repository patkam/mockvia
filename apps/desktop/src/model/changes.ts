import type { LogEntry, SocketMoment } from "@mockvia/engine";
import {
  type ConditionValue,
  defaultGraphqlUrl,
  endpointId,
  exampleOf,
  fieldsFromJson,
  freeId,
  hiddenValue,
  type Method,
  type MockFile,
  type MockResponse,
  methods,
  readGraphql,
  scalarText,
  slug,
} from "@mockvia/schema";
import type { CurlRequest } from "./curl.js";
import {
  type MatcherDraft,
  type MockDraft,
  matcherDraft,
  matcherFile,
  mockDraft,
  type ResponseDraft,
  responseDraft,
  withBodyMode,
} from "./draft.js";
import {
  bodyOfTest,
  type GraphqlTest,
  graphqlFile,
  isInRequest,
  queryFor,
  readSent,
  settingsOfSent,
  testOfSent,
} from "./graphql.js";
import { readJson, writeJson } from "./json-text.js";
import { isNamed, type Row, rowsOf, splitUrl } from "./rows.js";

export type MockKind = "rest" | "graphql" | "websocket";

export const kindOf = ({
  graphql,
  websocket,
}: {
  graphql?: object | undefined;
  websocket?: object | undefined;
}): MockKind => (websocket ? "websocket" : graphql ? "graphql" : "rest");

export interface TestRequest {
  method: string;
  url: string;
  headers: Row[];
  body: string;
  graphql?: GraphqlTest;
  websocket?: SocketMoment;
}

export const templateNames = [
  "ok",
  "empty",
  "bad-request",
  "not-found",
  "unauthorized",
  "server-error",
  "slow",
] as const;
export type TemplateName = (typeof templateNames)[number];

export const responseTemplates: Readonly<Record<TemplateName, MockResponse>> = {
  ok: { status: 200, body: {} },
  empty: { status: 200, body: [] },
  "bad-request": { status: 400, body: { message: "bad request" } },
  "not-found": { status: 404, body: { message: "not found" } },
  unauthorized: { status: 401, body: { message: "unauthorized" } },
  "server-error": { status: 500, body: { message: "server error" } },
  slow: { status: 200, body: {}, delayMs: 5000 },
};

export const graphqlTemplates = {
  ok: { status: 200, body: { data: {} } },
  errors: {
    status: 200,
    body: { data: null, errors: [{ message: "something went wrong" }] },
  },
  partial: {
    status: 200,
    body: {
      data: {},
      errors: [{ message: "part of the data is missing" }],
    },
  },
  unauthenticated: {
    status: 200,
    body: {
      data: null,
      errors: [
        {
          message: "not signed in",
          extensions: { code: "UNAUTHENTICATED" },
        },
      ],
    },
  },
  "server-error": responseTemplates["server-error"],
  slow: { status: 200, body: { data: {} }, delayMs: 5000 },
} as const satisfies Record<string, MockResponse>;

export const websocketTemplates = {
  message: { messages: [{ body: { status: "ready" } }] },
  updates: {
    messages: [
      { body: { status: "pending" } },
      { body: { status: "working" }, delayMs: 2000 },
      { body: { status: "done" }, delayMs: 2000 },
    ],
  },
  closed: { messages: [{ close: { code: 1011, reason: "server error" } }] },
  lost: { messages: [{ fault: "reset" }] },
  silent: { messages: [{ fault: "timeout" }] },
} as const satisfies Record<string, MockResponse>;

const templates = {
  rest: responseTemplates,
  graphql: graphqlTemplates,
  websocket: websocketTemplates,
};

type ResponseTemplate =
  | TemplateName
  | keyof typeof graphqlTemplates
  | keyof typeof websocketTemplates;

export function templatesOf(
  draft: MockDraft,
): [ResponseTemplate, MockResponse][] {
  return Object.entries(templates[kindOf(draft)]) as [
    ResponseTemplate,
    MockResponse,
  ][];
}

export function autoId(
  {
    method,
    url,
    graphql,
    websocket,
  }: Pick<MockDraft, "method" | "url"> &
    Partial<Pick<MockDraft, "graphql" | "websocket">>,
  taken: readonly string[],
): string {
  if (graphql) {
    const settings = graphqlFile(graphql);
    return freeId(endpointId({ method, url, graphql: settings }), taken);
  }
  const kind = websocket ? "WS" : method;
  const words = [kind === "ANY" ? "" : kind, url.replace(/\\./g, "-")];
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

export function newGraphqlMock(
  mocks: readonly MockFile[],
  taken: readonly string[],
): MockDraft {
  const known = mocks.find(({ graphql }) => graphql)?.url;
  const draft = mockDraft({
    id: "mock",
    method: "POST",
    url: known ?? defaultGraphqlUrl,
    graphql: { type: "query" },
    default: "ok",
    responses: { ok: graphqlTemplates.ok },
  });
  return { ...draft, base: undefined, autoId: true, id: autoId(draft, taken) };
}

export function newWebsocketMock(taken: readonly string[]): MockDraft {
  const draft = mockDraft({
    id: "mock",
    method: "GET",
    url: "/ws",
    websocket: { connect: "message" },
    responses: { message: websocketTemplates.message },
  });
  return { ...draft, base: undefined, autoId: true, id: autoId(draft, taken) };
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
    websocket:
      draft.websocket?.connect === key
        ? { connect: undefined }
        : draft.websocket,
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

const knownMethod = (name: string): Method =>
  methods.find((method) => method === name.toUpperCase()) ?? "ANY";

const ignoredHeaders =
  /^(host|connection|content-length|accept|accept-.*|content-type|user-agent|origin|referer|cache-control|pragma|cookie|sec-.*|dnt|priority|postman-token|if-.*|upgrade|upgrade-.*)$/i;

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

export const opensWebsocket = ({ url, headers }: CurlRequest) =>
  /^wss?:/i.test(url) ||
  headers.some(
    ([name, value]) =>
      name.toLowerCase() === "upgrade" && value.toLowerCase() === "websocket",
  );

export function matcherOf(
  request: CurlRequest,
  id: string,
  kind: MockKind = "rest",
): MatcherDraft {
  const { url, headers, body } = request;
  const sent = kind === "graphql" ? readSent(request) : undefined;
  const type =
    headers.find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? "";
  const isForm = /x-www-form-urlencoded/i.test(type);
  const useful = headers.filter(
    ([name, value]) => !ignoredHeaders.test(name) && value !== "",
  );
  const conditions = sent
    ? fieldsFromJson(sent.call.variables).fields
    : bodyConditions(body, type);
  const fields = rowsOf(conditions);
  const matcher = matcherDraft({ id });
  return withBodyMode(
    {
      ...matcher,
      when: kind === "websocket" ? "connect" : undefined,
      query: sent ? [] : splitUrl(url).query,
      headers: rowsOf({}, Object.fromEntries(useful)),
      fields,
    },
    fields.length === 0 ? "none" : isForm ? "form" : "json",
  );
}

export function matcherOfMessage(text: string, id: string): MatcherDraft {
  const matcher = matcherDraft({ id });
  const fields = rowsOf(bodyConditions(text, ""));
  if (fields.length > 0) {
    return withBodyMode({ ...matcher, fields }, "json");
  }
  const value = text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  return { ...matcher, bodyMode: "regex", regex: { value, ignoreCase: false } };
}

const hasConditions = (matcher: MatcherDraft) =>
  matcher.query.length > 0 || matcher.fields.length > 0;

export function mockOf(
  request: CurlRequest,
  taken: readonly string[],
  response: MockResponse = responseTemplates.ok,
): MockDraft {
  const { path } = splitUrl(request.url);
  if (opensWebsocket(request)) {
    const draft = { ...newWebsocketMock(taken), url: path };
    const matcher = matcherOf(request, "matcher-1", "websocket");
    return {
      ...draft,
      id: autoId(draft, taken),
      matchers: hasConditions(matcher)
        ? [{ ...matcher, response: draft.websocket?.connect }]
        : [],
    };
  }
  const sent = readSent(request);
  const graphql = sent && settingsOfSent(sent);
  const query = graphql && sent?.call.query;
  const isPlain = graphql && response === responseTemplates.ok;
  const draft: MockDraft = {
    ...mockDraft({
      id: "mock",
      method: graphql ? "POST" : knownMethod(request.method),
      url: path,
      default: "ok",
      responses: { ok: isPlain ? graphqlTemplates.ok : response },
      ...(query !== undefined && { check: { body: { query } } }),
    }),
    graphql,
  };
  const matcher = matcherOf(request, "matcher-1", kindOf({ graphql }));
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

export function testRequestOf(
  request: CurlRequest,
  kind: MockKind = opensWebsocket(request)
    ? "websocket"
    : kindOf({ graphql: readSent(request) }),
): TestRequest {
  const sent = kind === "graphql" ? readSent(request) : undefined;
  if (sent) {
    return {
      method: "POST",
      url: splitUrl(request.url).path,
      headers: rowsOf(Object.fromEntries(request.headers)),
      body: "",
      graphql: testOfSent(sent),
    };
  }
  const { path, query } = splitUrl(request.url);
  const search = new URLSearchParams(
    query.map(({ name, value }) => [name, value]),
  );
  return {
    method: request.method,
    url: search.size > 0 ? `${path}?${search}` : path,
    headers: rowsOf(Object.fromEntries(request.headers)),
    body: request.body,
    ...(kind === "websocket" && { websocket: "connect" }),
  };
}

export function sentRequest({ graphql, ...request }: TestRequest) {
  if (request.websocket === "connect") return { ...request, body: "" };
  return graphql
    ? { ...request, method: "POST", body: writeJson(bodyOfTest(graphql)) }
    : request;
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

function sampleGraphql(
  { graphql, check, responses, fallback }: MockDraft,
  matcher: MatcherDraft | undefined,
  matched: string,
): GraphqlTest | undefined {
  if (!graphql) return undefined;
  const body = matcher?.check?.body ?? check?.body;
  const saved = readGraphql(body);
  const wanted = matcher?.response ?? fallback;
  const response = responses.find(({ key }) => key === wanted) ?? responses[0];
  const given = matched === "" ? {} : (JSON.parse(matched) as object);
  return {
    query: saved?.call.query ?? queryFor(graphql, response?.body ?? ""),
    operationName: graphql.operation.trim(),
    variables: writeJson({ ...saved?.call.variables, ...given }),
  };
}

export function sampleRequest(
  draft: MockDraft,
  wanted?: MatcherDraft,
): TestRequest {
  const matcher = wanted?.groups.length
    ? matcherDraft(exampleOf(matcherFile(wanted, [])))
    : wanted;
  const used = (rows: readonly Row[] = []) =>
    rows.filter(
      (row) => row.on && isNamed(row) && row.kind !== "missing" && !row.not,
    );
  const query = new URLSearchParams(
    used(matcher?.query).map((row) => [row.name, sampleOf(row)]),
  );
  const mode = matcher?.bodyMode ?? "none";
  const fields = (
    mode === "none" || mode === "regex" ? [] : used(matcher?.fields)
  ).filter(({ name }) => !draft.graphql || !isInRequest(name));
  const isForm = mode === "form" && !draft.graphql;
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
  const body =
    fields.length === 0 ? "" : isForm ? form.toString() : sampleJson(fields);
  const graphql = sampleGraphql(draft, wanted, body);
  const moment = wanted && !wanted.when ? "message" : "connect";
  return {
    method: draft.method === "ANY" ? "GET" : draft.method,
    url: `${samplePath(draft)}${query.size > 0 ? `?${query}` : ""}`,
    headers,
    body: graphql ? "" : body,
    ...(graphql && { graphql }),
    ...(draft.websocket && { websocket: moment }),
  };
}
