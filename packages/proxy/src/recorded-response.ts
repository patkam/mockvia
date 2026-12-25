import {
  headerText,
  hiddenValue,
  isSecretName,
  type MockResponse,
  secretHeaders,
} from "@mockvia/schema";
import { charsetOf } from "./decode.js";
import type { Exchange } from "./recorder.js";

type Json = NonNullable<MockResponse["body"]>;

export interface Secret {
  place: string;
  hidden: boolean;
}

export interface RecordedResponse {
  response: MockResponse;
  secrets: Secret[];
}

const notKept =
  /^(content-(length|encoding)|date|age|etag|last-modified|expires|vary|via|server|server-timing|x-powered-by|x-request-id|x-correlation-id|x-runtime|x-mockvia-.*|access-control-.*|alt-svc|strict-transport-security|nel|report-to|reporting-endpoints|cf-.*|x-amz-.*|x-amzn-.*|x-cache.*|x-served-by|x-timer|traceparent|tracestate)$/i;
const automaticType = /^application\/json(;\s*charset="?utf-8"?)?$/i;
const secretInText =
  /(password|passwd|token|secret|api[-_]?key)["']?\s*[=:]\s*["']?[^\s"'<>&]/i;

const jsonPair = /("([^"\\]+)"\s*:\s*")((?:[^"\\]|\\.)+)(?=")/g;

export const escapeTemplates = (text: string) => text.replaceAll("{{", "\\{{");

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readJson(text: string): { value: unknown } | undefined {
  let isLossy = false;
  const check = (
    _key: string,
    value: unknown,
    context?: { source?: string },
  ) => {
    const source = context?.source ?? "";
    if (typeof value === "number" && /^-?\d+$/.test(source)) {
      isLossy ||= BigInt(source) !== BigInt(value);
    }
    return value;
  };
  try {
    const value: unknown = JSON.parse(text, check);
    return isLossy ? undefined : { value };
  } catch {
    return undefined;
  }
}

class Cleaner {
  readonly secrets: Secret[] = [];
  readonly #hide: boolean;

  constructor(hide: boolean) {
    this.#hide = hide;
  }

  secret<Value>(place: string, value: Value, hidden: Value): Value {
    this.#found(place, this.#hide);
    return this.#hide ? hidden : value;
  }

  #found(place: string, hidden: boolean): void {
    if (this.secrets.some((secret) => secret.place === place)) return;
    this.secrets.push({ place, hidden });
  }

  json(value: unknown, path = "", isSecret = false): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.json(item, `${path}[*]`, isSecret));
    }
    if (isObject(value)) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          this.json(
            item,
            path === "" ? key : `${path}.${key}`,
            isSecret || isSecretName(key),
          ),
        ]),
      );
    }
    if (typeof value === "string") {
      const text = escapeTemplates(value);
      return isSecret && value !== ""
        ? this.secret(path, text, hiddenValue)
        : text;
    }
    return isSecret && typeof value === "number"
      ? this.secret(path, value, 0)
      : value;
  }

  header(name: string, value: string): string {
    if (isSecretName(name)) return this.secret(name, value, hiddenValue);
    if (name.toLowerCase() !== "location") return value;
    return value.replace(
      /([?&#])([^=&#]+)=([^&#]+)/g,
      (whole, mark: string, param: string) =>
        isSecretName(param)
          ? this.secret(
              `${name} ${param}`,
              whole,
              `${mark}${param}=${hiddenValue}`,
            )
          : whole,
    );
  }

  text(text: string): string {
    const cleaned = text.replace(
      jsonPair,
      (whole, before: string, key: string) =>
        isSecretName(key)
          ? this.secret(key, whole, `${before}${hiddenValue}`)
          : whole,
    );
    if (secretInText.test(cleaned.replaceAll(hiddenValue, ""))) {
      this.#found("body", false);
    }
    return escapeTemplates(cleaned);
  }
}

function withId(body: unknown, id: string | undefined): unknown {
  if (id === undefined || !isObject(body)) return body;
  const type = String(Number(id)) === id ? "number" : "string";
  return typeof body.id === type && String(body.id) === id
    ? { ...body, id: "{{params.id}}" }
    : body;
}

function idIn({ path }: Exchange, url: string): string | undefined {
  const at = url.split("/").indexOf(":id");
  return at < 0 ? undefined : path.split("/")[at];
}

export function recordedResponse(
  exchange: Exchange,
  { url, hide }: { url: string; hide: boolean },
): RecordedResponse {
  const cleaner = new Cleaner(hide);
  const headers: Record<string, string | string[]> = {};
  for (const [name, value] of exchange.headers) {
    const key = name.toLowerCase();
    if (secretHeaders.has(key) || notKept.test(name)) continue;
    if (key === "content-type" || !headerText.test(value)) continue;
    const text = escapeTemplates(cleaner.header(name, value));
    const same = Object.keys(headers).find((old) => old.toLowerCase() === key);
    if (same === undefined) headers[name] = text;
    else headers[same] = [headers[same] as string | string[], text].flat();
  }
  const type = exchange.headers.find(
    ([name]) => name.toLowerCase() === "content-type",
  )?.[1];
  const json = /[/+]json\b/i.test(type ?? "")
    ? readJson(exchange.body)
    : undefined;
  const isValue = json !== undefined && typeof json.value !== "string";
  if (type !== undefined && !(isValue && automaticType.test(type))) {
    const charset = charsetOf(type);
    headers["Content-Type"] = charset ? type.replace(charset, "utf-8") : type;
  }
  const body = isValue
    ? withId(cleaner.json(json.value), idIn(exchange, url))
    : cleaner.text(exchange.body);
  const response: MockResponse = { status: exchange.status };
  if (Object.keys(headers).length > 0) response.headers = headers;
  if (body !== "") response.body = body as Json;
  return { response, secrets: cleaner.secrets };
}
