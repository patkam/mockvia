import {
  askedAnswer,
  graphqlBodyInQuery,
  type ReadGraphql,
  readGraphql,
} from "@mockvia/schema";
import type { RenderContext } from "./render.js";
import type { RequestView } from "./request.js";
import { jsonType, type RenderedResponse } from "./response.js";

export interface GraphqlRequest {
  read: ReadGraphql;
  view: RequestView;
}

const mostListed = 10;
const mostStored = 1000;

function bodyOf({ method, query, body }: RequestView): unknown {
  if (method === "GET") {
    return graphqlBodyInQuery((name) => query.get(name)?.[0]);
  }
  return method === "POST" && body.kind === "json" ? body.value : undefined;
}

export function graphqlRequestOf(
  view: RequestView,
): GraphqlRequest | undefined {
  const value = bodyOf(view);
  const read = readGraphql(value);
  if (!read) return undefined;
  if (view.method === "POST") return { read, view };
  const body = { kind: "json", text: JSON.stringify(value), value } as const;
  return { read, view: { ...view, body } };
}

export class StoredQueries {
  readonly #queries = new Map<string, string>();
  readonly #asked = new Set<string>();

  filled(view: RequestView): RequestView {
    const { query, hash = "" } = graphqlRequestOf(view)?.read.call ?? {};
    const known = this.#queries.get(hash);
    if (query !== undefined || known === undefined) return view;
    if (view.method === "GET") {
      return { ...view, query: new Map([...view.query, ["query", [known]]]) };
    }
    const value = { ...(bodyOf(view) as object), query: known };
    const body = { kind: "json", text: JSON.stringify(value), value } as const;
    return { ...view, body };
  }

  mustAsk(view: RequestView): boolean {
    const { query, hash } = graphqlRequestOf(view)?.read.call ?? {};
    if (hash === undefined) return false;
    if (query !== undefined) {
      this.#queries.set(hash, query);
      dropOldest(this.#queries);
      return false;
    }
    if (this.#asked.has(hash)) return false;
    this.#asked.add(hash);
    dropOldest(this.#asked);
    return true;
  }
}

function dropOldest(kept: Map<string, unknown> | Set<string>): void {
  const [oldest] = kept.keys();
  if (kept.size > mostStored && oldest !== undefined) kept.delete(oldest);
}

export function isUnknownQuery(view: RequestView): boolean {
  const call = graphqlRequestOf(view)?.read.call;
  return call?.isPersisted === true && call.query === undefined;
}

export function unknownQueryResponse(): RenderedResponse {
  const error = {
    message: "PersistedQueryNotFound",
    extensions: { code: "PERSISTED_QUERY_NOT_FOUND" },
  };
  return {
    status: 200,
    headers: [["Content-Type", jsonType]],
    body: JSON.stringify({ errors: [error] }),
    delayMs: 0,
    fault: undefined,
    stateChange: undefined,
  };
}

export function onlyAsked(
  body: unknown,
  { graphql, warn }: RenderContext,
): unknown {
  if (!graphql) return body;
  const asked = askedAnswer(graphql, body);
  if (asked.missing.length > 0) {
    const names = asked.missing.slice(0, mostListed).join(", ");
    warn(`data ไม่มี field ที่ query ขอ: ${names}`);
  }
  return asked.body;
}
