import { randomUUID } from "node:crypto";
import {
  type GraphqlOperation,
  hiddenValue,
  secretHeaders,
} from "@mockvia/schema";
import type { Outcome, Reply, TriedMatcher } from "./engine.js";
import { type HarLog, toHar } from "./har.js";
import type { HeaderList, StateChange } from "./response.js";
import {
  type LoggedMessage,
  type LoggedSocket,
  withMessage,
} from "./socket-log.js";

export const mostLogEntries = 1000;
export const longestLoggedBody = 64 * 1024;
const messageEventsEveryMs = 100;

export interface LoggedHeader {
  name: string;
  value: string;
}

export interface LoggedBody {
  text: string;
  size: number;
  truncated: boolean;
}

export interface LogEntry {
  id: number;
  time: string;
  method: string;
  url: string;
  session?: string;
  path: string;
  query: LoggedHeader[];
  headers: LoggedHeader[];
  body: LoggedBody;
  graphql?: GraphqlOperation;
  websocket?: LoggedSocket;
  outcome: Outcome | "proxy" | "cors-preflight";
  mock?: string;
  matcher?: string;
  response?: string;
  tried: TriedMatcher[];
  status: number | null;
  responseHeaders: LoggedHeader[];
  responseBody: LoggedBody;
  stateChange?: StateChange;
  warnings: string[];
  durationMs?: number;
  closedByClient?: boolean;
}

export type LogEvent =
  | { type: "added" | "updated"; entry: LogEntry }
  | { type: "cleared"; session?: string };

export interface ReceivedRequest {
  method: string;
  url: string;
  session?: string | undefined;
  headers: readonly [string, string][];
  body: Uint8Array;
  bodySize: number;
}

export type LoggedReply = Pick<
  Reply,
  "status" | "body" | "fault" | "warnings" | "stateChange"
> & {
  headers: HeaderList;
  match?: Reply["match"];
  forwarded?: boolean;
  websocket?: boolean;
};

export interface ReceivedBody {
  bytes: Uint8Array;
  size: number;
}

export interface ForwardedBodies {
  request: ReceivedBody;
  response: ReceivedBody;
}

function hideSecrets(headers: readonly [string, string][]): LoggedHeader[] {
  return headers.map(([name, value]) => ({
    name,
    value: secretHeaders.has(name.toLowerCase()) ? hiddenValue : value,
  }));
}

export function logBody(bytes: Uint8Array, size: number): LoggedBody {
  return {
    text: new TextDecoder().decode(bytes.subarray(0, longestLoggedBody)),
    size,
    truncated: size > longestLoggedBody,
  };
}

const isOpen = ({ status, websocket }: LogEntry) =>
  websocket !== undefined && websocket.closed === undefined && status === 101;

export class RequestLog {
  #entries: LogEntry[] = [];
  #lastId = 0;
  #id = randomUUID();
  readonly #waiting = new Map<number, NodeJS.Timeout>();
  readonly #listeners = new Set<(event: LogEvent) => void>();

  get entries(): readonly LogEntry[] {
    return this.#entries;
  }

  get id(): string {
    return this.#id;
  }

  get lastId(): number {
    return this.#lastId;
  }

  add(request: ReceivedRequest, reply: LoggedReply): number {
    const { match, warnings, stateChange, fault } = reply;
    const [path = "", search = ""] = request.url.split(/\?(.*)/s);
    const responseBody = Buffer.from(fault ? "" : (reply.body ?? ""));
    const answered = fault === undefined || fault === "empty";
    this.#lastId += 1;
    const entry: LogEntry = {
      id: this.#lastId,
      time: new Date().toISOString(),
      method: request.method,
      url: request.url,
      session: request.session,
      path,
      query: [...new URLSearchParams(search)].map(([name, value]) => ({
        name,
        value,
      })),
      headers: hideSecrets(request.headers),
      body: logBody(request.body, request.bodySize),
      graphql: match?.graphql,
      ...(reply.websocket && { websocket: { messages: [], count: 0 } }),
      outcome: reply.forwarded ? "proxy" : (match?.outcome ?? "cors-preflight"),
      mock: match?.mock,
      matcher: match?.matcher,
      response: match?.response,
      tried: match?.tried ?? [],
      status: answered ? reply.status : null,
      responseHeaders: answered
        ? hideSecrets(
            reply.headers.flatMap(([name, value]) =>
              [value].flat().map((item): [string, string] => [name, item]),
            ),
          )
        : [],
      responseBody: logBody(responseBody, responseBody.byteLength),
      stateChange,
      warnings,
    };
    this.#entries.push(entry);
    if (this.#entries.length > mostLogEntries) {
      const oldest = this.#entries.findIndex((kept) => !isOpen(kept));
      this.#entries.splice(Math.max(oldest, 0), 1);
    }
    this.#emit({ type: "added", entry });
    return entry.id;
  }

  finish(
    id: number,
    {
      forwarded,
      ...result
    }: Required<Pick<LogEntry, "durationMs" | "closedByClient">> & {
      forwarded?: ForwardedBodies;
      warnings?: string[];
    },
  ): void {
    this.#change(id, (current) => ({
      ...current,
      ...result,
      ...(forwarded && {
        body: logBody(forwarded.request.bytes, forwarded.request.size),
        responseBody: logBody(
          forwarded.response.bytes,
          forwarded.response.size,
        ),
      }),
    }));
    this.#emitUpdated(id);
  }

  addMessage(id: number, message: LoggedMessage): void {
    this.#change(id, (entry) => ({
      ...entry,
      websocket: withMessage(entry.websocket as LoggedSocket, message),
    }));
    if (this.#waiting.has(id)) return;
    const timer = setTimeout(() => this.#emitUpdated(id), messageEventsEveryMs);
    this.#waiting.set(id, timer.unref());
  }

  closeSocket(
    id: number,
    {
      closed,
      durationMs,
    }: { closed: LoggedSocket["closed"] & object; durationMs: number },
  ): void {
    this.#change(id, (entry) => ({
      ...entry,
      websocket: { ...(entry.websocket as LoggedSocket), closed },
      durationMs,
    }));
    this.#emitUpdated(id);
  }

  clear(session?: string): void {
    this.#id = randomUUID();
    const isCleared = (entry: LogEntry) =>
      session === undefined || entry.session === session;
    this.#entries = this.#entries.flatMap((entry) => {
      if (!isCleared(entry)) return [entry];
      return isOpen(entry)
        ? [{ ...entry, websocket: { messages: [], count: 0 } }]
        : [];
    });
    this.#emit({ type: "cleared", session });
    for (const entry of this.#entries.filter(isCleared)) {
      this.#emit({ type: "added", entry });
    }
  }

  subscribe(listener: (event: LogEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  toHar(): HarLog {
    return toHar(this.#entries);
  }

  #change(id: number, change: (entry: LogEntry) => LogEntry): void {
    const index = this.#entries.findLastIndex((entry) => entry.id === id);
    const current = this.#entries[index];
    if (current) this.#entries[index] = change(current);
  }

  #emitUpdated(id: number): void {
    clearTimeout(this.#waiting.get(id));
    this.#waiting.delete(id);
    const entry = this.#entries.findLast((kept) => kept.id === id);
    if (entry) this.#emit({ type: "updated", entry });
  }

  #emit(event: LogEvent): void {
    for (const listener of this.#listeners) listener(event);
  }
}
