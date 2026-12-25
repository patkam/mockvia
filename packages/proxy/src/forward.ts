import { Readable } from "node:stream";
import { Agent } from "undici";
import { endToEnd, type HeaderPairs, withoutHeaders } from "./headers.js";

export interface ForwardedRequest {
  method: string;
  url: string;
  headers: Readonly<HeaderPairs>;
  body: Uint8Array | AsyncIterable<Uint8Array>;
}

export interface ForwardOptions {
  target: string;
  headers?: Readonly<Record<string, string>>;
  fresh?: boolean;
  signal?: AbortSignal;
}

export interface ForwardedReply {
  status: number;
  headers: HeaderPairs;
  body: Readable;
}

export class ForwardError extends Error {
  readonly reason: string;

  constructor(reason: string, cause: unknown) {
    super(reason, { cause });
    this.name = "ForwardError";
    this.reason = reason;
  }
}

const cacheChecks = [
  "if-none-match",
  "if-modified-since",
  "if-match",
  "if-unmodified-since",
];

function reasonOf(error: unknown): string {
  const { code, message } = error as NodeJS.ErrnoException;
  return code || message || String(error);
}

function basePathOf({ pathname }: URL): string {
  return pathname.replace(/\/+$/, "");
}

export function pathOf(url: string): string {
  const path = url.replace(/^https?:\/\/[^/?#]*/i, "").replace(/#.*$/s, "");
  return path.startsWith("/") ? path : `/${path}`;
}

function toWire(text: string): string {
  return Buffer.from(text, "utf8").toString("latin1");
}

function localLocation(value: string, target: URL): string {
  const base = basePathOf(target);
  const path = value.toLowerCase().startsWith(`${target.origin}/`)
    ? value.slice(target.origin.length)
    : value;
  const isOwnPath = path.startsWith("/") && !path.startsWith("//");
  if (!isOwnPath) return value;
  if (base === "") return path;
  const rest = path.slice(base.length);
  return path.startsWith(base) && /^([/?#]|$)/.test(rest)
    ? pathOf(rest)
    : value;
}

function localHeader(name: string, value: string, target: URL): string {
  switch (name.toLowerCase()) {
    case "location":
      return localLocation(value, target);
    case "set-cookie":
      return value.replace(/;\s*domain=[^;]*/gi, "");
    default:
      return value;
  }
}

export class Forwarder {
  readonly #agent = new Agent({ bodyTimeout: 0 });

  async send(
    request: ForwardedRequest,
    { target, headers = {}, fresh = false, signal }: ForwardOptions,
  ): Promise<ForwardedReply> {
    const to = new URL(target);
    const isWhole = request.body instanceof Uint8Array;
    const added = Object.entries(headers);
    const kept = withoutHeaders(endToEnd(request.headers), [
      "host",
      "expect",
      ...(isWhole ? ["content-length"] : []),
      ...(fresh ? cacheChecks : []),
      ...added.map(([name]) => name.toLowerCase()),
    ]);
    const isEmpty = isWhole && (request.body as Uint8Array).byteLength === 0;
    try {
      const reply = await this.#agent.request({
        origin: to.origin,
        path: `${basePathOf(to)}${pathOf(request.url)}`,
        method: request.method as "GET",
        headers: [...kept, ...added].flat(),
        body: isEmpty
          ? null
          : isWhole
            ? (request.body as Uint8Array)
            : Readable.from(request.body, { objectMode: false }),
        responseHeaders: "raw",
        ...(signal && { signal }),
      });
      return {
        status: reply.statusCode,
        headers: endToEnd(pairsOf(reply.headers)).map(([name, value]) => [
          name,
          toWire(localHeader(name, value, to)),
        ]),
        body: reply.body,
      };
    } catch (error) {
      throw new ForwardError(reasonOf(error), error);
    }
  }

  close(): Promise<void> {
    return this.#agent.destroy();
  }
}

function pairsOf(raw: unknown): HeaderPairs {
  const flat = raw as string[];
  return flat.flatMap((name, index) =>
    index % 2 === 0 ? [[name, flat[index + 1] as string]] : [],
  );
}
