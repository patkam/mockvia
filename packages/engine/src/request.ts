export type HeaderValues = Readonly<
  Record<string, string | readonly string[] | undefined>
>;

export type SocketMoment = "connect" | "message";

export interface MockRequest {
  websocket?: SocketMoment;
  method: string;
  url: string;
  headers?: HeaderValues;
  body?: string | Uint8Array;
}

export type RequestBody =
  | { kind: "none" | "too-large" }
  | { kind: "text"; text: string }
  | { kind: "json" | "form"; text: string; value: unknown };

export interface RequestView {
  websocket?: SocketMoment | undefined;
  method: string;
  path: string;
  segments: readonly string[];
  search: string;
  query: ReadonlyMap<string, readonly string[]>;
  headers: ReadonlyMap<string, string>;
  body: RequestBody;
}

export function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function groupValues(params: URLSearchParams): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const [name, value] of params) {
    const values = groups.get(name);
    if (values) values.push(value);
    else groups.set(name, [value]);
  }
  return groups;
}

function parseForm(text: string): Record<string, string | string[]> {
  const groups = groupValues(new URLSearchParams(text));
  return Object.fromEntries(
    [...groups].map(([name, values]) => [
      name,
      values.length === 1 ? (values[0] as string) : values,
    ]),
  );
}

function readBody(
  body: string | Uint8Array | undefined,
  contentType: string,
  mostBytes: number,
): RequestBody {
  if (body === undefined || body.length === 0) return { kind: "none" };
  const bytes =
    typeof body === "string" ? Buffer.byteLength(body) : body.byteLength;
  if (bytes > mostBytes) return { kind: "too-large" };
  const text = typeof body === "string" ? body : new TextDecoder().decode(body);
  if (/^application\/x-www-form-urlencoded\b/i.test(contentType)) {
    return { kind: "form", text, value: parseForm(text) };
  }
  try {
    return { kind: "json", text, value: JSON.parse(text) };
  } catch {
    return { kind: "text", text };
  }
}

export function viewRequest(
  { websocket, method, url, headers = {}, body }: MockRequest,
  mostBodyBytes: number,
): RequestView {
  const target = url.replace(/^https?:\/\/[^/?#]*/i, "").replace(/#.*$/s, "");
  const mark = target.indexOf("?");
  const rawPath = (mark < 0 ? target : target.slice(0, mark)) || "/";
  const search = mark < 0 ? "" : target.slice(mark + 1);
  const names = new Map(
    Object.entries(headers).flatMap(([name, value]) =>
      value === undefined
        ? []
        : [
            [
              name.toLowerCase(),
              typeof value === "string" ? value : value.join(", "),
            ],
          ],
    ),
  );
  return {
    websocket,
    method: method.toUpperCase(),
    path: decode(rawPath),
    segments: rawPath.slice(1).split("/").map(decode),
    search,
    query: groupValues(new URLSearchParams(search)),
    headers: names,
    body: readBody(body, names.get("content-type") ?? "", mostBodyBytes),
  };
}
