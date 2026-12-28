import type { ResourceInfo } from "@mockvia/protocol";
import type { MockFile, StateItem } from "@mockvia/schema";
import {
  responseTemplates,
  type TestRequest,
  withMatcher,
  withResponse,
} from "./changes.js";
import type { MatcherDraft, MockDraft } from "./draft.js";
import { writeJson } from "./json-text.js";
import { rowsOf } from "./rows.js";

type Resource = Pick<ResourceInfo, "prefix">;
type Route = Pick<MockFile, "method" | "url">;

const writes = ["POST", "PUT", "PATCH"];

export function routesOf<Mock extends Route>(
  { prefix = "" }: Resource,
  collection: string,
  mocks: readonly Mock[],
): Mock[] {
  const url = `${prefix}/${collection}`;
  return mocks.filter(
    (mock) =>
      typeof mock.url === "string" &&
      (mock.url === url || mock.url.startsWith(`${url}/`)),
  );
}

export function routeRequest(
  { method, url }: Route,
  [item = {}]: readonly StateItem[],
): TestRequest {
  const { id, ...fields } = item;
  const path = typeof url === "string" ? url : "/";
  const hasBody = writes.includes(method);
  return {
    method: method === "ANY" ? "GET" : method,
    url: path.replace(/:[^/]+/g, encodeURIComponent(String(id ?? 1))),
    headers: rowsOf(hasBody ? { "Content-Type": "application/json" } : {}),
    body: hasBody ? writeJson(fields) : "",
  };
}

export function withErrorMatcher(draft: MockDraft): {
  draft: MockDraft;
  matcher: MatcherDraft;
} {
  const name = writes.includes(draft.method) ? "bad-request" : "server-error";
  const current = draft.responses.find(({ id }) => id === name);
  const added = current
    ? { draft, response: current }
    : withResponse(draft, name, responseTemplates[name]);
  const next = withMatcher(added.draft);
  const matcher = { ...next.matcher, response: added.response.key };
  const matchers = next.draft.matchers.map((other) =>
    other.key === matcher.key ? matcher : other,
  );
  return { draft: { ...next.draft, matchers }, matcher };
}

export function fieldsOf(items: readonly StateItem[]): string[] {
  return [...new Set(["id", ...items.flatMap((item) => Object.keys(item))])];
}

export function cellText(value: unknown): string {
  if (value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}
