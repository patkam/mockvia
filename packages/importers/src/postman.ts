import {
  distinguish,
  type Exchange,
  type HeaderPairs,
  recordedResponse,
  responseId,
} from "@mockvia/proxy";
import {
  endpointKey,
  freeId,
  type Matcher,
  type Method,
  type MockResponse,
  methods,
  slug,
} from "@mockvia/schema";
import type { ImportProblem } from "./api-document.js";
import type { DraftMock } from "./api-mocks.js";
import { labelFrom } from "./labels.js";
import { basePathOf, paramName } from "./url.js";
import {
  isObject,
  type JsonObject,
  listOf,
  objectOf,
  textOf,
} from "./values.js";

interface SavedExample {
  name: string;
  exchange: Exchange;
}

interface Endpoint {
  method: Method;
  url: string;
  examples: SavedExample[];
}

export interface PostmanMocks {
  title: string;
  basePath: string;
  drafts: DraftMock[];
  problems: ImportProblem[];
}

type Variables = Readonly<Record<string, string>>;

const slot = /\{\{([^{}]+)\}\}/g;
const mostFills = 5;

function variablesOf(value: unknown): Variables {
  return Object.fromEntries(
    listOf(value)
      .map(objectOf)
      .filter(({ key }) => typeof key === "string")
      .map(({ key, value: text }) => [key, String(text ?? "")]),
  );
}

function fill(text: string, variables: Variables): string {
  let filled = text;
  for (let times = 0; times < mostFills; times += 1) {
    const next = filled.replace(
      slot,
      (whole, name: string) => variables[name.trim()] || whole,
    );
    if (next === filled) break;
    filled = next;
  }
  return filled;
}

const rawUrl = (url: unknown): string => {
  if (typeof url === "string") return url;
  const { raw, host, path, protocol } = objectOf(url);
  if (typeof raw === "string") return raw;
  const place = [host].flat().filter(Boolean).join(".");
  const start = protocol ? `${protocol}://${place}` : place;
  return [start, ...[path].flat().filter(Boolean)].join("/");
};

function addressOf(
  url: unknown,
  variables: Variables,
): { base: string; path: string } {
  const [address = ""] = rawUrl(url).split(/[?#]/);
  const [, first = "", rest = ""] =
    /^((?:[a-z][\w+.-]*:\/\/)?[^/]*)(.*)$/is.exec(address) ?? [];
  const host = fill(first, variables);
  const isKnown = /^([a-z][\w+.-]*:\/\/|\/)/i.test(host);
  return {
    base: isKnown && !host.includes("{{") ? basePathOf(host) : "",
    path: fill(rest, variables),
  };
}

function urlFrom(path: string): string {
  const taken: string[] = [];
  const url = path
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => {
      const [, named] = /^:(.+)$/.exec(segment) ?? [];
      const [, inSlot] = /\{\{([^{}]+)\}\}/.exec(segment) ?? [];
      const name = named ?? inSlot;
      if (name === undefined) return segment.replaceAll("*", "%2A");
      const free = paramName(name, taken);
      taken.push(free);
      return `:${free}`;
    })
    .join("/");
  return `/${url}`;
}

function pairsOf(value: unknown, variables: Variables): HeaderPairs {
  return listOf(value)
    .map(objectOf)
    .filter(({ key, disabled }) => typeof key === "string" && key && !disabled)
    .map(({ key, value: text }) => [
      String(key),
      fill(String(text ?? ""), variables),
    ]);
}

function sentBody(
  body: JsonObject,
  headers: HeaderPairs,
  variables: Variables,
): Pick<Exchange, "requestType" | "requestBody"> {
  const given = headers.find(([name]) => /^content-type$/i.test(name))?.[1];
  if (body.mode === "urlencoded" || body.mode === "formdata") {
    const fields = pairsOf(body[body.mode], variables);
    return {
      requestType: "application/x-www-form-urlencoded",
      requestBody: new URLSearchParams(fields).toString(),
    };
  }
  return {
    requestType: given ?? "application/json",
    requestBody: fill(textOf(body.raw), variables),
  };
}

function searchOf(url: unknown, variables: Variables): string {
  const { query } = objectOf(url);
  if (Array.isArray(query)) {
    return new URLSearchParams(pairsOf(query, variables)).toString();
  }
  return fill(rawUrl(url).split(/\?(.*)/s)[1] ?? "", variables);
}

function exampleFrom(
  saved: JsonObject,
  parent: JsonObject,
  method: Method,
  url: string,
  variables: Variables,
): SavedExample {
  const original = isObject(saved.originalRequest)
    ? saved.originalRequest
    : parent;
  const headers = pairsOf(original.header, variables);
  const answered = pairsOf(saved.header, {});
  const isTyped = answered.some(([name]) => /^content-type$/i.test(name));
  const body = textOf(saved.body);
  const looksJson =
    saved._postman_previewlanguage === "json" || /^\s*[[{]/.test(body);
  return {
    name: textOf(saved.name),
    exchange: {
      method,
      path: url,
      search: searchOf(original.url, variables),
      ...sentBody(objectOf(original.body), headers, variables),
      status: typeof saved.code === "number" ? saved.code : 200,
      headers:
        isTyped || !looksJson
          ? answered
          : [...answered, ["Content-Type", "application/json"]],
      body,
    },
  };
}

function mockOfEndpoint({ method, url, examples }: Endpoint): DraftMock {
  const notes: string[] = [];
  const responses: Record<string, MockResponse> = {};
  const hidden = new Set<string>();
  const ids = new Map<Exchange, string>();
  const usable = examples.filter(({ name, exchange: { status } }) => {
    const isUsable = status >= 200 && status <= 599;
    if (!isUsable) {
      notes.push(`ไม่ได้นำเข้า response "${name}" เพราะ status นี้ใช้ไม่ได้`);
    }
    return isUsable;
  });
  for (const { name, exchange } of usable) {
    const { response, secrets } = recordedResponse(exchange, {
      url: "",
      hide: true,
    });
    for (const { place } of secrets) hidden.add(place);
    const taken = Object.keys(responses);
    const id = slug(name)
      ? freeId(slug(name), taken)
      : responseId(exchange.status, taken);
    responses[id] = { ...labelFrom(name), ...response };
    ids.set(exchange, id);
  }
  if (usable.length === 0) {
    notes.push("ไม่มี example ที่บันทึกไว้ จึงสร้าง response 200 เปล่าให้");
    responses.ok = { status: 200 };
  }
  if (hidden.size > 0) {
    notes.push(`พบค่าลับและแทนด้วย *** แล้ว: ${[...hidden].join(", ")}`);
  }
  const isOk = ({ status }: Exchange) => status < 300;
  const best = (exchanges: readonly Exchange[]) =>
    ids.get(exchanges.find(isOk) ?? (exchanges[0] as Exchange));
  const all = usable.map(({ exchange }) => exchange);
  const variants = distinguish(all, true);
  const matchers =
    variants.length > 1
      ? variants
          .filter(({ conditions }) => Object.keys(conditions).length > 0)
          .map(({ conditions, exchanges }, index): Matcher => {
            const response = best(exchanges) as string;
            return { id: `matcher-${index + 1}`, ...conditions, response };
          })
      : [];
  return {
    mock: {
      method,
      url,
      default: usable.length > 0 ? (best(all) as string) : "ok",
      responses,
      ...(matchers.length > 0 && { matchers }),
    },
    notes,
  };
}

export function mocksOfCollection(
  content: JsonObject,
  usesBase: (basePath: string) => boolean,
): PostmanMocks {
  const problems: ImportProblem[] = [];
  const found: {
    method: Method;
    base: string;
    path: string;
    request: JsonObject;
    saved: JsonObject[];
    variables: Variables;
  }[] = [];

  const visit = (
    items: unknown,
    folders: readonly string[],
    outer: Variables,
  ) => {
    for (const item of listOf(items).map(objectOf)) {
      const names = [...folders, textOf(item.name)];
      const variables = { ...outer, ...variablesOf(item.variable) };
      if (Array.isArray(item.item)) {
        visit(item.item, names, variables);
        continue;
      }
      const request = isObject(item.request)
        ? item.request
        : { url: item.request, method: "GET" };
      const name = (textOf(request.method) || "GET").toUpperCase();
      const method = methods.find((known) => known === name);
      const place = names.filter(Boolean).join(" › ");
      if (method === undefined || method === "ANY") {
        problems.push({ place, message: "Mockvia ไม่รองรับ method นี้" });
        continue;
      }
      if (rawUrl(request.url).trim() === "") {
        problems.push({ place, message: "request นี้ไม่มี URL" });
        continue;
      }
      found.push({
        method,
        ...addressOf(request.url, variables),
        request,
        saved: listOf(item.response).map(objectOf),
        variables,
      });
    }
  };
  visit(content.item, [], variablesOf(content.variable));

  const basePath = found.find(({ base }) => base !== "")?.base ?? "";
  const endpoints = new Map<string, Endpoint>();
  for (const { method, base, path, request, saved, variables } of found) {
    const url = urlFrom(`${usesBase(basePath) ? base : ""}${path}`);
    const key = endpointKey({ method, url });
    const endpoint = endpoints.get(key) ?? { method, url, examples: [] };
    endpoint.examples.push(
      ...saved.map((item) =>
        exampleFrom(item, request, method, endpoint.url, variables),
      ),
    );
    endpoints.set(key, endpoint);
  }
  return {
    title: textOf(objectOf(content.info).name),
    basePath,
    drafts: [...endpoints.values()].map(mockOfEndpoint),
    problems,
  };
}
