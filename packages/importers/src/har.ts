import {
  decodeBody,
  type Exchange,
  type HeaderPairs,
  proposeMocks,
  type RecordedMock,
} from "@mockvia/proxy";
import {
  isPasswordName,
  type Matcher,
  type Method,
  methods,
} from "@mockvia/schema";
import type { ImportProblem } from "./api-document.js";
import type { DraftMock } from "./api-mocks.js";
import { type JsonObject, listOf, objectOf, textOf } from "./values.js";

export interface HarChoices {
  hosts?: readonly string[] | undefined;
  paths?: readonly string[] | undefined;
  mergesIds?: boolean | undefined;
}

export interface HarSummary {
  hosts: { name: string; count: number; isChosen: boolean }[];
  pageFiles: number;
  mergeable: string[];
  mergesIds: boolean;
}

interface HarMocks {
  title: string;
  basePath: string;
  drafts: DraftMock[];
  problems: ImportProblem[];
  summary: HarSummary;
}

interface ApiRequest {
  method: string;
  url: URL;
  request: JsonObject;
  response: JsonObject;
}

type ReadEntry = { exchange: Exchange; lacksBody: boolean } | string;

const pageFileType =
  /^(text\/(html|css|javascript|x-component)|application\/(x-)?(javascript|ecmascript|font.*|wasm|manifest\+json)|(image|font|audio|video)\/.*)$/i;

const mayHaveBody = (method: string, status: number) =>
  method !== "HEAD" && status !== 204 && (status < 300 || status >= 400);

const noAnswer = "request นี้ไม่ได้คำตอบ";
const cachedAnswer =
  "browser ใช้คำตอบจาก cache ให้ปิด cache ใน DevTools แล้ว export ใหม่";

function headersOf(value: unknown): HeaderPairs {
  return listOf(value)
    .map(objectOf)
    .filter(({ name }) => /^[^:]/.test(textOf(name)))
    .map(({ name, value: text }) => [textOf(name), textOf(text)]);
}

function typeOf(response: JsonObject): string {
  const given = headersOf(response.headers).find(
    ([name]) => name.toLowerCase() === "content-type",
  )?.[1];
  const type = given ?? textOf(objectOf(response.content).mimeType);
  return type === "x-unknown" ? "" : type;
}

function isPageFile(entry: JsonObject): boolean {
  const kind = entry._resourceType;
  if (typeof kind === "string") {
    return !["xhr", "fetch", "websocket"].includes(kind);
  }
  const isRead = objectOf(entry.request).method === "GET";
  const [type = ""] = typeOf(objectOf(entry.response)).split(";");
  return isRead && pageFileType.test(type.trim());
}

function isPreflight({ method, request }: ApiRequest): boolean {
  return (
    method === "OPTIONS" &&
    headersOf(request.headers).some(
      ([name]) => name.toLowerCase() === "access-control-request-method",
    )
  );
}

function apiRequestOf(entry: JsonObject): ApiRequest | undefined {
  const request = objectOf(entry.request);
  const address = textOf(request.url);
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (!/^(https?|wss?):$/.test(url.protocol)) return undefined;
  const method = textOf(request.method).toUpperCase();
  return { method, url, request, response: objectOf(entry.response) };
}

function sentBody(
  request: JsonObject,
): Pick<Exchange, "requestType" | "requestBody"> {
  const { mimeType, text, params } = objectOf(request.postData);
  const requestType = textOf(mimeType);
  const isForm = /x-www-form-urlencoded/i.test(requestType);
  if (textOf(text) !== "" || !isForm) {
    return { requestType, requestBody: textOf(text) };
  }
  const fields = headersOf(params);
  return { requestType, requestBody: new URLSearchParams(fields).toString() };
}

function statusProblem(status: number): string | undefined {
  if (status <= 0) return noAnswer;
  if (status === 304) return cachedAnswer;
  return status >= 200 && status <= 599 ? undefined : `status ${status} ใช้ไม่ได้`;
}

async function readRequest({
  method,
  url,
  request,
  response,
}: ApiRequest): Promise<ReadEntry> {
  const status = Number(response.status) || 0;
  const { protocol, pathname, search } = url;
  if (/^wss?:$/.test(protocol) || status === 101) return "ยังไม่รองรับ WebSocket";
  if (!methods.includes(method as Method) || method === "ANY") {
    return `ยังไม่รองรับ method ${method}`;
  }
  const problem = statusProblem(status);
  if (problem !== undefined) return problem;
  const content = objectOf(response.content);
  const isBase64 = content.encoding === "base64";
  const type = typeOf(response);
  const decoded = await decodeBody(
    Buffer.from(textOf(content.text), isBase64 ? "base64" : "utf8"),
    isBase64 ? [["content-type", type]] : [],
  );
  if ("problem" in decoded) {
    return decoded.problem === "binary"
      ? "คำตอบไม่ใช่ข้อความ เช่นเป็นรูปหรือไฟล์"
      : "คำตอบใหญ่เกิน 2 MB";
  }
  const headers = headersOf(response.headers).filter(
    ([name]) => name.toLowerCase() !== "content-type",
  );
  return {
    lacksBody:
      content.text === undefined &&
      (Number(content.size) > 0 ||
        (Number(content.size) < 0 && mayHaveBody(method, status))),
    exchange: {
      method: method as Method,
      path: pathname,
      search: search.slice(1),
      ...sentBody(request),
      status,
      headers: type === "" ? headers : [...headers, ["Content-Type", type]],
      body: decoded.text,
    },
  };
}

function isUnder(path: string, places: readonly string[]): boolean {
  return (
    places.length === 0 ||
    places
      .map((place) => place.replace(/\/*\*?$/, ""))
      .some((place) => path === place || path.startsWith(`${place}/`))
  );
}

function passwordsIn(matchers: readonly Matcher[]): string[] {
  const names = matchers.flatMap(({ query = {}, body }) =>
    [query, body && "fields" in body ? body.fields : {}].flatMap(Object.keys),
  );
  return [...new Set(names)].filter((name) =>
    name.split(/[.[\]]+/).some(isPasswordName),
  );
}

function draftOf(
  { mock: { id: _id, ...mock }, paths, isMerged, secrets }: RecordedMock,
  lacking: ReadonlySet<string>,
): DraftMock {
  const { matchers = [], responses, method } = mock;
  const wired = [mock.default, ...matchers.map(({ response }) => response)];
  const unwired = Object.keys(responses).filter((id) => !wired.includes(id));
  const passwords = passwordsIn(matchers);
  const hidden = secrets.filter((secret) => secret.hidden);
  const notes = [
    hidden.length > 0 &&
      `พบค่าลับและแทนด้วย *** แล้ว: ${hidden.map(({ place }) => place).join(", ")}`,
    passwords.length > 0 &&
      `matcher เก็บค่าของ ${passwords.join(", ")} จาก HAR ไว้ เพราะเป็นสิ่งที่แยกคำตอบ ถ้าเป็นรหัสจริงให้แก้ก่อนใส่ git`,
    unwired.length > 0 &&
      !isMerged &&
      `request เหมือนกันแต่ได้คำตอบต่างกัน จึงยังไม่มี matcher ไป response ${unwired.join(", ")}`,
    paths.some((path) => lacking.has(`${method} ${path}`)) &&
      "HAR ไม่มี body ของบางคำตอบ จึงยังไม่มี body ให้ export ใหม่พร้อมเนื้อหา",
  ].filter((note) => note !== false);
  return { mock, notes };
}

function hostsOf(
  requests: readonly ApiRequest[],
  wanted: readonly string[] | undefined,
): HarSummary["hosts"] {
  const counts = new Map<string, number>();
  for (const { url } of requests) {
    counts.set(url.host, (counts.get(url.host) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({
      name,
      count,
      isChosen: wanted?.includes(name) ?? true,
    }))
    .sort((left, right) => right.count - left.count);
}

export async function mocksOfHar(
  content: JsonObject,
  { hosts: wanted, paths = [], mergesIds = false }: HarChoices = {},
): Promise<HarMocks> {
  const { entries, pages } = objectOf(content.log);
  const all = listOf(entries).map(objectOf);
  const requests = all
    .filter((entry) => !isPageFile(entry))
    .flatMap((entry) => apiRequestOf(entry) ?? []);
  const asked = requests.filter((request) => !isPreflight(request));
  const hosts = hostsOf(asked, wanted);
  const chosen = new Set(
    hosts.filter(({ isChosen }) => isChosen).map(({ name }) => name),
  );

  const exchanges = new Map<string, Exchange>();
  const problems = new Map<string, ImportProblem>();
  const answered = new Set<string>();
  const lacking = new Set<string>();
  for (const request of asked) {
    const { method, url } = request;
    if (!chosen.has(url.host) || !isUnder(url.pathname, paths)) continue;
    const place = `${method} ${url.pathname}`;
    const read = await readRequest(request);
    if (typeof read === "string") {
      problems.set(`${place} ${read}`, { place, message: read });
      continue;
    }
    const { exchange, lacksBody } = read;
    const { search, requestBody, status } = exchange;
    const key = JSON.stringify([place, search, requestBody, status]);
    exchanges.delete(key);
    exchanges.set(key, exchange);
    answered.add(place);
    if (lacksBody) lacking.add(place);
  }

  const propose = (merge: string[]) =>
    proposeMocks([...exchanges.values()], [], {
      merge,
      keepSecrets: [],
      matchPasswords: true,
    });
  const separate = propose([]);
  const { suggestions } = separate;
  const { mocks } = mergesIds
    ? propose(suggestions.map(({ key }) => key))
    : separate;
  return {
    title: textOf(objectOf(listOf(pages)[0]).title),
    basePath: "",
    drafts: mocks.map((mock) => draftOf(mock, lacking)),
    problems: [...problems.values()].filter(
      ({ place, message }) =>
        !answered.has(place) || ![noAnswer, cachedAnswer].includes(message),
    ),
    summary: {
      hosts,
      pageFiles: all.filter(isPageFile).length,
      mergeable: suggestions.map(
        ({ key, url }) => `${key.split(" ")[0]} ${url}`,
      ),
      mergesIds,
    },
  };
}
