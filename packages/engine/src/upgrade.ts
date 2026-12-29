import { type IncomingMessage, type Server, STATUS_CODES } from "node:http";
import type { Socket } from "node:net";
import type { Duplex } from "node:stream";
import type { ProjectFile } from "@mockvia/schema";
import { WebSocketServer } from "ws";
import { allowsOrigin } from "./cors.js";
import { type MockEngine, matchHeader, type Reply } from "./engine.js";
import { EngineError } from "./engine-error.js";
import { headerPairs, matchHeaderName } from "./http-headers.js";
import type { MockRequest } from "./request.js";
import { errorResponse, type RenderedResponse } from "./response.js";
import { sessionIn } from "./session-name.js";
import { mockTokenHeader, sameToken } from "./token.js";

export const isWebSocket = ({ method, headers }: IncomingMessage) =>
  method === "GET" && headers.upgrade?.toLowerCase() === "websocket";

function answerWithoutUpgrade(
  server: Server,
  message: IncomingMessage,
  socket: Duplex,
  head: Buffer,
): void {
  const { method, url, httpVersion } = message;
  const headers = headerPairs(message)
    .filter(([name]) => !/^(upgrade|http2-settings)$/i.test(name))
    .map(([name, value]) => {
      const isList = name.toLowerCase() === "connection";
      const kept = isList
        ? value.replace(/\b(upgrade|http2-settings)\b\s*,?\s*/gi, "")
        : value;
      return `${name}: ${kept}\r\n`;
    });
  const start = `${method} ${url} HTTP/${httpVersion}\r\n${headers.join("")}\r\n`;
  socket.unshift(Buffer.concat([Buffer.from(start, "latin1"), head]));
  server.emit("connection", socket);
}

function mayConnect(
  project: ProjectFile,
  { origin, host }: IncomingMessage["headers"],
): boolean {
  if (origin === undefined || allowsOrigin(project, origin)) return true;
  return URL.canParse(origin) && new URL(origin).host === host;
}

function refuse(
  socket: Duplex,
  { status, headers, body = "" }: RenderedResponse,
  shownMatch: string | undefined,
): void {
  const lines = [
    `HTTP/1.1 ${status} ${STATUS_CODES[status]}`,
    ...headers.map(([name, value]) => `${name}: ${value}`),
    ...(shownMatch === undefined ? [] : [`${matchHeaderName}: ${shownMatch}`]),
    `Content-Length: ${Buffer.byteLength(body)}`,
    "Connection: close",
  ];
  socket.end(`${lines.join("\r\n")}\r\n\r\n${body}`);
}

export function acceptWebSockets(
  server: Server,
  engine: MockEngine,
  token: string | undefined,
): void {
  const webSockets = new WebSocketServer({ noServer: true });
  const matched = new WeakMap<IncomingMessage, string>();
  const shown = (text: string) =>
    engine.project.matchHeader === false ? undefined : text;
  webSockets.on("headers", (headers, message) => {
    const text = matched.get(message);
    if (text !== undefined) headers.push(`${matchHeaderName}: ${text}`);
  });

  const refuseAndLog = (
    message: IncomingMessage,
    socket: Duplex,
    request: MockRequest,
    reply: Reply,
  ) => {
    refuse(socket, reply, shown(matchHeader(reply.match)));
    const id = engine.log.add(
      {
        method: request.method,
        url: request.url,
        session: sessionIn(request.headers),
        headers: headerPairs(message),
        body: new Uint8Array(),
        bodySize: 0,
      },
      { ...reply, websocket: true },
    );
    engine.log.finish(id, { durationMs: 0, closedByClient: false });
  };

  server.on("upgrade", (message, socket, head) => {
    if (!isWebSocket(message)) {
      answerWithoutUpgrade(server, message, socket, head);
      return;
    }
    socket.on("error", () => undefined);
    const { url = "/", headers } = message;
    const request: MockRequest = {
      websocket: "connect",
      method: "GET",
      url,
      headers,
    };
    const given = headers[mockTokenHeader]?.toString();
    if (token !== undefined && !sameToken(token, given)) {
      const error = new EngineError(
        "UNAUTHORIZED",
        "mock server นี้ต้องใช้ token ให้ส่งใน header X-Mockvia-Token",
      );
      refuse(socket, errorResponse(error), shown("unauthorized"));
      return;
    }
    const match = engine.match(request);
    if (match.outcome === "no-mock") {
      refuseAndLog(message, socket, request, engine.preview(request));
      return;
    }
    if (!mayConnect(engine.project, headers)) {
      const error = new EngineError(
        "ORIGIN_NOT_ALLOWED",
        `หน้าเว็บที่ ${headers.origin} เชื่อมต่อ WebSocket ไม่ได้ ให้เพิ่มใน cors ของ mockvia.yaml`,
      );
      const warnings = [error.message];
      const reply = { ...errorResponse(error), match, warnings };
      refuseAndLog(message, socket, request, reply);
      return;
    }
    const text = shown(matchHeader(match));
    if (text !== undefined) matched.set(message, text);
    webSockets.handleUpgrade(message, socket, head, (webSocket) =>
      engine.sockets.accept({
        webSocket,
        socket: socket as Socket,
        message,
        request,
      }),
    );
  });
}
