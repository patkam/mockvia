import { type Method, methods } from "@mockvia/schema";
import { type DecodeProblem, decodeBody } from "./decode.js";
import type { HeaderPairs } from "./headers.js";

export interface Exchange {
  method: Method;
  path: string;
  search: string;
  requestType: string;
  requestBody: string;
  status: number;
  headers: HeaderPairs;
  body: string;
  mock?: string | undefined;
}

export interface ReceivedExchange {
  method: string;
  url: string;
  requestType: string;
  requestBody: Uint8Array;
  status: number;
  headers: HeaderPairs;
  body: Uint8Array;
  mock?: string | undefined;
}

export type SkipReason = DecodeProblem | "method" | "full";

export interface Skipped {
  method: string;
  path: string;
  reason: SkipReason;
}

const mostExchanges = 2000;
const mostCharacters = 100 * 1024 * 1024;

const sizeOf = ({ body, requestBody }: Exchange) =>
  body.length + requestBody.length;

export class Recorder {
  #exchanges = new Map<string, Exchange>();
  #skipped = new Map<string, Skipped>();
  #size = 0;
  #recording = false;
  readonly #listeners = new Set<() => void>();

  get recording(): boolean {
    return this.#recording;
  }

  get exchanges(): Exchange[] {
    return [...this.#exchanges.values()];
  }

  get skipped(): Skipped[] {
    return [...this.#skipped.values()];
  }

  start(): void {
    this.#recording = true;
    this.#skipped.clear();
    this.#emit();
  }

  stop(): void {
    if (!this.#recording) return;
    this.#recording = false;
    this.#emit();
  }

  async add(received: ReceivedExchange): Promise<void> {
    const { url, requestType, status, headers, mock } = received;
    const [path = "", search = ""] = url.split(/\?(.*)/s);
    const method = methods.find((name) => name === received.method);
    const decoded = await decodeBody(received.body, headers);
    if (method === undefined || method === "ANY") {
      this.#skip({ method: received.method, path, reason: "method" });
      return;
    }
    if ("problem" in decoded) {
      this.#skip({ method, path, reason: decoded.problem });
      return;
    }
    const requestBody = new TextDecoder().decode(received.requestBody);
    const exchange: Exchange = {
      method,
      path,
      search,
      requestType,
      requestBody,
      status,
      headers,
      body: decoded.text,
      mock,
    };
    const key = JSON.stringify([method, url, requestBody, status]);
    const old = this.#exchanges.get(key);
    const size = this.#size + sizeOf(exchange) - (old ? sizeOf(old) : 0);
    const isFull = !old && this.#exchanges.size >= mostExchanges;
    if (isFull || size > mostCharacters) {
      this.#skip({ method, path, reason: "full" });
      return;
    }
    this.#exchanges.delete(key);
    this.#exchanges.set(key, exchange);
    this.#size = size;
    this.#emit();
  }

  drop(exchanges: Iterable<Exchange>): void {
    const dropped = new Set(exchanges);
    for (const [key, exchange] of this.#exchanges) {
      if (!dropped.has(exchange)) continue;
      this.#exchanges.delete(key);
      this.#size -= sizeOf(exchange);
    }
    this.#emit();
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #skip(skipped: Skipped): void {
    const { method, path, reason } = skipped;
    this.#skipped.set(`${reason} ${method} ${path}`, skipped);
    this.#emit();
  }

  #emit(): void {
    for (const listener of this.#listeners) listener();
  }
}
