import { randomUUID } from "node:crypto";
import {
  foreignKeyOf,
  isStateItem,
  type MockResponse,
  nextNumber,
  type StateItem,
  stateKeyOf,
} from "@mockvia/schema";
import { EngineError } from "./engine-error.js";
import type { Render, RenderContext } from "./render.js";
import type { RequestView } from "./request.js";
import type { Resource } from "./resource.js";
import {
  dependentsOf,
  type Listed,
  listItems,
  withRelated,
} from "./resource-query.js";
import {
  compileHeaders,
  errorResponse,
  type HeaderList,
  jsonType,
  type RenderedResponse,
  type StateChange,
} from "./response.js";
import { SingleStore } from "./single-store.js";
import type { StateStore } from "./state-store.js";

interface Answer {
  status?: number;
  body: unknown;
  headers?: HeaderList;
  stateChange?: StateChange;
}

type Respond = (context: RenderContext, resource: Resource) => Answer;

function missing(context: RenderContext, message: string): Answer {
  context.warn(message);
  return { status: 404, body: {} };
}

function sentItem({ body }: RequestView): StateItem {
  if (body.kind === "none") return {};
  if (body.kind === "too-large") {
    throw new EngineError(
      "BODY_TOO_LARGE",
      "body ใหญ่เกินที่เก็บได้ เพิ่ม matchBodyBytes ใน mockvia.yaml ได้",
    );
  }
  const item = "value" in body ? body.value : undefined;
  if (isStateItem(item)) return item;
  throw new EngineError("STATE_ITEM_INVALID", "body ต้องเป็น JSON object");
}

function addressOf(
  { headers, path }: RequestView,
  search: string,
  more = "",
): string {
  const host = headers.get("host");
  const isSecure = headers.get("x-forwarded-proto") === "https";
  const origin = host ? `${isSecure ? "https" : "http"}://${host}` : "";
  return `${origin}${encodeURI(path)}${more}${search && `?${search}`}`;
}

function pageHeaders(
  request: RequestView,
  { total, page }: Listed,
): HeaderList {
  if (total === undefined) return [];
  const counted: HeaderList = [["X-Total-Count", String(total)]];
  if (!page) return counted;
  const { current, last } = page;
  const linkTo = (name: string, wanted: number) => {
    const search = new URLSearchParams(request.search);
    search.set("_page", String(wanted));
    return `<${addressOf(request, search.toString())}>; rel="${name}"`;
  };
  const links = [
    linkTo("first", 1),
    ...(current > 1 ? [linkTo("prev", current - 1)] : []),
    ...(current < last ? [linkTo("next", current + 1)] : []),
    linkTo("last", last),
  ];
  return [...counted, ["Link", links.join(", ")]];
}

function freshId(store: StateStore, { settings }: Resource): string | number {
  let id = settings.newId === "uuid" ? undefined : nextNumber(store.list());
  if (id === undefined) return randomUUID();
  while (store.has(String(id))) id += 1;
  return id;
}

function add(
  { request }: RenderContext,
  resource: Resource,
  store: StateStore,
): Answer {
  const { key } = store.rules;
  const sent = sentItem(request);
  const id = stateKeyOf(sent, key);
  if (id !== undefined && store.has(id)) {
    throw new EngineError(
      "STATE_ITEM_EXISTS",
      `มีรายการที่ "${key}" เป็น ${id} แล้วใน "${store.name}"`,
    );
  }
  const isGiven = sent[key] !== undefined && sent[key] !== null;
  const item = isGiven ? sent : { ...sent, [key]: freshId(store, resource) };
  const added = store.add(item, randomUUID);
  const location = addressOf(request, "", `/${encodeURIComponent(added)}`);
  return {
    status: 201,
    body: item,
    headers: [["Location", location]],
    stateChange: { store: store.name, action: "add", key: added },
  };
}

function removeWithDependents(
  resource: Resource,
  collection: string,
  id: string,
): boolean {
  if (!resource.collection(collection)?.remove(id)) return false;
  for (const dependent of dependentsOf(resource, collection, id)) {
    removeWithDependents(resource, dependent.collection, dependent.id);
  }
  return true;
}

function answerOne(
  context: RenderContext,
  resource: Resource,
  collection: string,
  store: StateStore,
  id: string,
): Answer | undefined {
  const { request } = context;
  const none = () => missing(context, `ไม่มีรายการ "${id}" ใน "${store.name}"`);
  const stateChange = { store: store.name, key: id };
  switch (request.method) {
    case "GET": {
      const item = store.get(id);
      return item
        ? { body: withRelated(resource, collection, request.query, item) }
        : none();
    }
    case "PUT":
    case "PATCH": {
      if (!store.has(id)) return none();
      const sent = sentItem(request);
      if (request.method === "PUT") store.exchange(id, sent);
      else store.update(id, sent);
      return {
        body: store.get(id),
        stateChange: { ...stateChange, action: "update" },
      };
    }
    case "DELETE":
      return removeWithDependents(resource, collection, id)
        ? { body: {}, stateChange: { ...stateChange, action: "remove" } }
        : none();
    default:
      return undefined;
  }
}

function answerAll(
  context: RenderContext,
  resource: Resource,
  collection: string,
  store: StateStore,
  items = store.list(),
): Answer | undefined {
  const { request } = context;
  if (request.method === "POST") return add(context, resource, store);
  if (request.method !== "GET") return undefined;
  const listed = listItems(resource, collection, items, request.query);
  return { body: listed.items, headers: pageHeaders(request, listed) };
}

function answerSingle(
  { request }: RenderContext,
  store: SingleStore,
): Answer | undefined {
  if (request.method === "GET") return { body: store.value };
  if (request.method !== "PUT" && request.method !== "PATCH") return undefined;
  const sent = sentItem(request);
  store.value = request.method === "PUT" ? sent : { ...store.value, ...sent };
  return {
    body: store.value,
    stateChange: { store: store.name, action: "update" },
  };
}

function segmentsAfter(
  { segments }: RequestView,
  { settings: { prefix = "" } }: Resource,
): readonly string[] {
  const before = prefix.split("/").slice(1);
  const fits = before.every((segment, index) => segment === segments[index]);
  return fits ? segments.slice(before.length) : [];
}

const respond: Respond = (context, resource) => {
  const { request } = context;
  const [name = "", id, nested, ...others] = segmentsAfter(request, resource);
  const store = resource.stores.get(name);
  const unknown = () =>
    missing(
      context,
      `resource "${resource.name}" ไม่มี ${request.method} ${request.path}`,
    );
  if (!store || others.length > 0) return unknown();
  if (id === undefined) {
    const answer =
      store instanceof SingleStore
        ? answerSingle(context, store)
        : answerAll(context, resource, name, store);
    return answer ?? unknown();
  }
  if (store instanceof SingleStore) return unknown();
  if (nested === undefined) {
    return answerOne(context, resource, name, store, id) ?? unknown();
  }
  const related = resource.collection(nested);
  if (!related || request.method !== "GET") return unknown();
  const key = foreignKeyOf(name);
  const items = related.list().filter((item) => String(item[key]) === id);
  return answerAll(context, resource, nested, related, items) ?? unknown();
};

export function compileResourceResponse(
  response: MockResponse,
  name: string,
): Render<RenderedResponse> {
  const { delayMs = 0, fault } = response;
  const renderHeaders = compileHeaders(response);
  const run = (context: RenderContext): RenderedResponse => {
    try {
      const answer = respond(context, context.resource(name));
      return {
        status: answer.status ?? 200,
        headers: [["Content-Type", jsonType], ...(answer.headers ?? [])],
        body: JSON.stringify(answer.body),
        delayMs,
        fault,
        stateChange: answer.stateChange,
      };
    } catch (error) {
      if (!(error instanceof EngineError)) throw error;
      context.warn(error.message);
      return { ...errorResponse(error), delayMs, fault };
    }
  };
  return (context) => {
    const rendered = run(context);
    const given = renderHeaders(context);
    const names = new Set(given.map(([header]) => header.toLowerCase()));
    const own = rendered.headers.filter(
      ([header]) => !names.has(header.toLowerCase()),
    );
    return { ...rendered, headers: [...own, ...given] };
  };
}
