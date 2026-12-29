import type { Fault, MockResponse, StateAction } from "@mockvia/schema";
import type { EngineError } from "./engine-error.js";
import {
  compileJsonText,
  compileText,
  compileValue,
  type Render,
  type RenderContext,
} from "./render.js";

export type HeaderList = [name: string, value: string | string[]][];

export interface StateChange {
  store: string;
  action: "add" | "update" | "remove" | "clear";
  key?: string;
}

export interface RenderedResponse {
  status: number;
  headers: HeaderList;
  body: string | undefined;
  delayMs: number;
  fault: Fault | undefined;
  stateChange: StateChange | undefined;
}

const framingHeaders = new Set(["content-length", "transfer-encoding"]);
const bodylessStatuses = new Set([204, 205, 304]);
export const jsonType = "application/json; charset=utf-8";
const textType = "text/plain; charset=utf-8";

function percentEncode(char: string): string {
  return [...Buffer.from(char)]
    .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`)
    .join("");
}

function compileHeader(name: string, text: string): Render<string> {
  const render = compileText(text);
  return (context) => {
    const value = render(context);
    const safe = value.replace(/[^\t\x20-\x7e\x80-\xff]/gu, percentEncode);
    if (safe !== value) {
      context.warn(
        `header ${name} มีตัวอักษรที่ส่งใน header ไม่ได้ จึงเข้ารหัสแบบ URL ให้`,
      );
    }
    return safe;
  };
}

export function compileHeaders({
  headers = {},
}: MockResponse): Render<HeaderList> {
  const compiled = Object.entries(headers)
    .filter(([name]) => !framingHeaders.has(name.toLowerCase()))
    .map(([name, value]) => {
      const render =
        typeof value === "string"
          ? compileHeader(name, value)
          : value.map((item) => compileHeader(name, item));
      return { name, render };
    });
  return (context) =>
    compiled.map(({ name, render }) => [
      name,
      typeof render === "function"
        ? render(context)
        : render.map((item) => item(context)),
    ]);
}

export type Reshape = (value: unknown, context: RenderContext) => unknown;

function compileBody(
  { body }: MockResponse,
  contentType: string | undefined,
  reshape: Reshape,
): Render<{ text: string; type: string } | undefined> {
  if (body === undefined) return () => undefined;
  if (
    typeof body === "string" &&
    contentType !== undefined &&
    /[/+]json\b/i.test(contentType)
  ) {
    const render = compileJsonText(body);
    return (context) => ({ text: render(context), type: jsonType });
  }
  const render = compileValue(body);
  return (context) => {
    const value = reshape(render(context), context);
    return typeof value === "string"
      ? { text: value, type: textType }
      : { text: JSON.stringify(value), type: jsonType };
  };
}

export function compileAction({
  add,
  update,
  remove,
}: StateAction): Render<StateChange | undefined> {
  const run = (
    act: (
      context: RenderContext,
      store: NonNullable<RenderContext["store"]>,
    ) => Omit<StateChange, "store"> | undefined,
  ): Render<StateChange | undefined> => {
    return (context) => {
      const { store } = context;
      const change = store && act(context, store);
      return change && { store: store.name, ...change };
    };
  };
  const missing = ({ warn }: RenderContext, store: string, key: string) =>
    warn(`ไม่มีรายการ "${key}" ใน store "${store}" จึงไม่มีอะไรเปลี่ยน`);

  if (add !== undefined) {
    const item = compileValue(add);
    return run((context, store) => ({
      action: "add",
      key: store.add(item(context), context.uuid),
    }));
  }
  if (update) {
    const target = compileText(update.key);
    const changes = compileValue(update.value ?? "{{body}}");
    return run((context, store) => {
      const key = target(context);
      if (store.update(key, changes(context))) return { action: "update", key };
      missing(context, store.name, key);
      return undefined;
    });
  }
  if (remove) {
    const target = compileText(remove);
    return run((context, store) => {
      const key = target(context);
      if (store.remove(key)) return { action: "remove", key };
      missing(context, store.name, key);
      return undefined;
    });
  }
  return run((_context, store) => {
    store.clear();
    return { action: "clear" };
  });
}

export function compileResponse(
  response: MockResponse,
  reshape: Reshape = (value) => value,
): Render<RenderedResponse> {
  const { status = 200, delayMs = 0, fault, state } = response;
  const act = state ? compileAction(state) : () => undefined;
  const headers = compileHeaders(response);
  const [, given] =
    Object.entries(response.headers ?? {}).find(
      ([name]) => name.toLowerCase() === "content-type",
    ) ?? [];
  const body = compileBody(response, given?.toString(), reshape);
  return (context) => {
    const stateChange = act(context);
    const sent = bodylessStatuses.has(status) ? undefined : body(context);
    const list = headers(context);
    if (sent && given === undefined) list.push(["Content-Type", sent.type]);
    return {
      status,
      headers: list,
      body: sent?.text,
      delayMs,
      fault,
      stateChange,
    };
  };
}

const errorStatuses: Partial<Record<EngineError["code"], number>> = {
  UNAUTHORIZED: 401,
  ORIGIN_NOT_ALLOWED: 403,
  MOCK_NOT_FOUND: 404,
  MATCHER_NOT_FOUND: 404,
  STATE_ITEM_INVALID: 400,
  STATE_ITEM_EXISTS: 409,
  STATE_FULL: 507,
  QUERY_INVALID: 400,
  BODY_TOO_LARGE: 413,
  PROXY_FAILED: 502,
};

export function errorResponse(
  { code, message }: EngineError,
  details: object = {},
): RenderedResponse {
  return {
    status: errorStatuses[code] ?? 500,
    headers: [["Content-Type", jsonType]],
    body: JSON.stringify({ error: { code, message, ...details } }),
    delayMs: 0,
    fault: undefined,
    stateChange: undefined,
  };
}
