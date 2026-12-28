import type { Socket } from "node:net";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import type { MockResponse } from "@mockvia/schema";
import { type RawData, WebSocket } from "ws";
import {
  type MockEngine,
  matchHeader,
  type SocketAnswer,
  type SocketStep,
} from "./engine.js";
import { headerPairs, matchHeaderName } from "./http-headers.js";
import type { MockRequest } from "./request.js";
import { logBody } from "./request-log.js";
import { sessionIn } from "./session-name.js";
import type { AcceptedSocket } from "./socket-hub.js";
import type { LoggedClose, LoggedMessage } from "./socket-log.js";
import type { SocketAction } from "./socket-response.js";

function bytesOf(data: RawData): Buffer {
  if (Array.isArray(data)) return Buffer.concat(data);
  return data instanceof ArrayBuffer ? Buffer.from(data) : data;
}

function loggedText(text: string) {
  const bytes = Buffer.from(text);
  return logBody(bytes, bytes.byteLength);
}

function loggedAction(
  action: SocketAction,
): Pick<LoggedMessage, "kind" | "body" | "code" | "reason"> {
  if (action.kind !== "message") return action;
  return { kind: "message", body: loggedText(action.text) };
}

export class SocketConnection {
  readonly id: number;
  readonly mock: string;
  readonly #engine: MockEngine;
  readonly #webSocket: WebSocket;
  readonly #socket: Socket;
  readonly #request: MockRequest;
  readonly #first: SocketAnswer;
  readonly #started = performance.now();
  readonly #ended = new AbortController();
  readonly #silenced = new AbortController();
  #closed: LoggedClose | undefined;

  constructor(
    engine: MockEngine,
    { webSocket, socket, message, request }: AcceptedSocket,
  ) {
    this.#engine = engine;
    this.#webSocket = webSocket;
    this.#socket = socket;
    this.#request = request;
    this.#first = engine.answerSocket(request);
    const { match, stateChange, warnings } = this.#first;
    this.mock = match.mock as string;
    const { matchHeader: showMatch = true } = engine.project;
    this.id = engine.log.add(
      {
        method: request.method,
        url: request.url,
        session: sessionIn(request.headers),
        headers: headerPairs(message),
        body: new Uint8Array(),
        bodySize: 0,
      },
      {
        match,
        status: 101,
        headers: showMatch ? [[matchHeaderName, matchHeader(match)]] : [],
        body: undefined,
        fault: undefined,
        stateChange,
        warnings,
        websocket: true,
      },
    );
  }

  start(): void {
    this.#webSocket.on("message", (data) => this.#receive(bytesOf(data)));
    this.#webSocket.on("error", () => undefined);
    this.#webSocket.on("close", (code, reason) => {
      this.#ended.abort();
      this.#engine.log.closeSocket(this.id, {
        closed: this.#closed ?? {
          code,
          reason: reason.toString(),
          by: "client",
        },
        durationMs: Math.round(performance.now() - this.#started),
      });
    });
    void this.#play(this.#first);
  }

  sendByHand(response: string | MockResponse): void {
    const answer = this.#engine.answerByHand(this.#request, response);
    void this.#play(answer, true);
  }

  async end(code: number, graceMs: number): Promise<void> {
    if (this.#webSocket.readyState === WebSocket.CLOSED) return;
    const closed = new Promise((resolve) =>
      this.#webSocket.once("close", resolve),
    );
    this.#close(code, "");
    const timer = setTimeout(() => this.#webSocket.terminate(), graceMs);
    await closed;
    clearTimeout(timer);
  }

  #receive(bytes: Buffer): void {
    const answer = this.#engine.answerSocket({
      ...this.#request,
      websocket: "message",
      body: bytes,
    });
    const { match, stateChange, warnings } = answer;
    const { outcome, matcher, response, tried } = match;
    this.#log({
      from: "client",
      kind: "message",
      body: logBody(bytes, bytes.byteLength),
      outcome,
      ...(matcher !== undefined && { matcher }),
      ...(response !== undefined && { response }),
      tried,
      ...(stateChange && { stateChange }),
      warnings,
    });
    void this.#play(answer);
  }

  async #play({ match, steps }: SocketAnswer, isByHand = false): Promise<void> {
    const stop = isByHand
      ? this.#ended.signal
      : AbortSignal.any([this.#ended.signal, this.#silenced.signal]);
    for (const step of steps) {
      if (step.delayMs > 0) {
        await sleep(step.delayMs, undefined, { signal: stop }).catch(
          () => undefined,
        );
      }
      if (stop.aborted) return;
      this.#run(step, match);
    }
  }

  #run(
    step: SocketStep,
    { websocket, outcome, matcher, response }: SocketAnswer["match"],
  ) {
    const { action, warnings } = step.run();
    this.#log({
      from: "mock",
      ...loggedAction(action),
      ...(websocket === "connect" &&
        outcome !== "manual" && { when: websocket }),
      outcome,
      ...(matcher !== undefined && { matcher }),
      ...(response !== undefined && { response }),
      warnings,
    });
    switch (action.kind) {
      case "message":
        this.#webSocket.send(action.text);
        break;
      case "close":
        this.#close(action.code, action.reason);
        break;
      case "reset":
        this.#closed = { code: 1006, reason: "", by: "mock" };
        this.#ended.abort();
        this.#socket.resetAndDestroy();
        break;
      case "silent":
        this.#silenced.abort();
        break;
    }
  }

  #close(code: number, reason: string): void {
    this.#closed ??= { code, reason, by: "mock" };
    this.#ended.abort();
    this.#webSocket.close(code, reason);
  }

  #log(message: Omit<LoggedMessage, "time">): void {
    this.#engine.log.addMessage(this.id, {
      time: new Date().toISOString(),
      ...message,
    });
  }
}
