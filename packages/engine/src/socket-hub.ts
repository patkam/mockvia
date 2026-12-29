import type { IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import type { MockResponse } from "@mockvia/schema";
import type { WebSocket } from "ws";
import type { MockEngine } from "./engine.js";
import { notFound } from "./not-found.js";
import type { MockRequest } from "./request.js";
import { sessionIn } from "./session-name.js";
import { SocketConnection } from "./socket-connection.js";

const closeGraceMs = 500;
const goingAway = 1001;

export interface OpenConnection {
  id: number;
  mock: string;
  url: string;
  session?: string;
  openedAt: string;
}

export interface SendByHand {
  response: string | MockResponse;
  connection?: number | undefined;
  session?: string | undefined;
}

export interface AcceptedSocket {
  webSocket: WebSocket;
  socket: Socket;
  message: IncomingMessage;
  request: MockRequest;
}

export class SocketHub {
  readonly #engine: MockEngine;
  readonly #open = new Map<number, SocketConnection>();
  readonly #info = new Map<number, OpenConnection>();

  constructor(engine: MockEngine) {
    this.#engine = engine;
  }

  accept(accepted: AcceptedSocket): void {
    const connection = new SocketConnection(this.#engine, accepted);
    const { id, mock } = connection;
    const { url, headers } = accepted.request;
    const session = sessionIn(headers);
    this.#open.set(id, connection);
    this.#info.set(id, {
      id,
      mock,
      url,
      ...(session !== undefined && { session }),
      openedAt: new Date().toISOString(),
    });
    accepted.webSocket.once("close", () => {
      this.#open.delete(id);
      this.#info.delete(id);
    });
    connection.start();
  }

  list(session?: string): OpenConnection[] {
    return [...this.#info.values()].filter(
      (open) => session === undefined || open.session === session,
    );
  }

  send(mockId: string, { response, connection, session }: SendByHand) {
    const mocks = this.#engine.mocks.filter(({ websocket }) => websocket);
    const mock = mocks.find(({ id }) => id === mockId);
    if (!mock) {
      const known = mocks.map(({ id }) => id);
      throw notFound("MOCK_NOT_FOUND", "mock ของ WebSocket", mockId, known);
    }
    if (
      typeof response === "string" &&
      !Object.hasOwn(mock.responses, response)
    ) {
      throw notFound(
        "RESPONSE_NOT_FOUND",
        `response ใน mock "${mockId}" ชื่อ`,
        response,
        Object.keys(mock.responses),
      );
    }
    const open = this.list(session).filter(({ mock }) => mock === mockId);
    const targets = open
      .map(({ id }) => id)
      .filter((id) => connection === undefined || id === connection);
    if (connection !== undefined && targets.length === 0) {
      throw notFound(
        "CONNECTION_NOT_FOUND",
        `การเชื่อมต่อของ mock "${mockId}" ที่เปิดอยู่เลข`,
        String(connection),
        open.map(({ id }) => String(id)),
      );
    }
    for (const id of targets) this.#open.get(id)?.sendByHand(response);
    return targets;
  }

  async closeAll(): Promise<void> {
    const open = [...this.#open.values()];
    await Promise.all(open.map((one) => one.end(goingAway, closeGraceMs)));
  }
}
