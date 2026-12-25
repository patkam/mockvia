import type { IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import fastifyCors, { type FastifyCorsOptions } from "@fastify/cors";
import {
  defaultMatchBodyBytes,
  defaultPort,
  defaultTimeoutMs,
} from "@mockvia/schema";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { type MockEngine, matchHeader, type Reply } from "./engine.js";
import { EngineError } from "./engine-error.js";
import type { HeaderList } from "./response.js";

const host = "127.0.0.1";
const matchHeaderName = "X-Mockvia-Match";
const preflightOutcome = "cors-preflight";
const corsMethods = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
];

export interface MockServer {
  url: string;
  port: number;
  close(): Promise<void>;
}

interface ReceivedBody {
  bytes: Uint8Array;
  size: number;
}

async function readBody(
  stream: IncomingMessage,
  mostBytes: number,
): Promise<ReceivedBody> {
  const kept: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of stream as AsyncIterable<Uint8Array>) {
    const room = mostBytes - size;
    if (room > 0) kept.push(chunk.subarray(0, room));
    size += chunk.byteLength;
  }
  return { bytes: Buffer.concat(kept), size };
}

function headerPairs({ rawHeaders }: IncomingMessage): [string, string][] {
  return rawHeaders.flatMap((name, index) =>
    index % 2 === 0 ? [[name, rawHeaders[index + 1] as string]] : [],
  );
}

function isPreflight({ method, headers }: FastifyRequest): boolean {
  return (
    method === "OPTIONS" &&
    headers.origin !== undefined &&
    headers["access-control-request-method"] !== undefined
  );
}

function wait(ms: number, reply: FastifyReply): Promise<boolean> {
  const { raw } = reply;
  return new Promise((resolve) => {
    if (raw.destroyed) {
      resolve(false);
      return;
    }
    const closed = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      raw.off("close", closed);
      resolve(true);
    }, ms);
    raw.once("close", closed);
  });
}

function sentHeaders(reply: FastifyReply): HeaderList {
  return Object.entries(reply.getHeaders()).map(([name, value]) => [
    name,
    Array.isArray(value) ? value.map(String) : String(value),
  ]);
}

function applyHeaders(
  engine: MockEngine,
  request: FastifyRequest,
  reply: FastifyReply,
  { headers, match }: Reply,
): void {
  for (const [name, value] of headers) reply.header(name, value);
  const { cors = true, matchHeader: showMatch = true } = engine.project;
  if (showMatch) reply.header(matchHeaderName, matchHeader(match));
  const exposed = "access-control-expose-headers";
  if (
    cors &&
    request.headers.origin !== undefined &&
    !reply.hasHeader(exposed)
  ) {
    const names = headers.map(([name]) => name);
    if (showMatch) names.push(matchHeaderName);
    if (names.length > 0) reply.header(exposed, [...new Set(names)].join(", "));
  }
}

async function send(
  reply: FastifyReply,
  { status, body, delayMs, fault }: Reply,
  timeoutMs: number,
): Promise<boolean> {
  if (delayMs > 0 && !(await wait(delayMs, reply))) return false;
  if (fault === "timeout" && !(await wait(timeoutMs, reply))) return false;
  if (fault === "timeout" || fault === "reset") {
    reply.hijack();
    reply.raw.socket?.resetAndDestroy();
    return true;
  }
  reply.code(status);
  if (fault === "empty") {
    reply.header("Connection", "close");
    reply.removeHeader("content-type");
    await reply.send();
    return true;
  }
  await reply.send(body === undefined ? undefined : Buffer.from(body));
  return true;
}

async function answer(
  engine: MockEngine,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const started = performance.now();
  const { matchBodyBytes = defaultMatchBodyBytes } = engine.project;
  const { raw } = request;
  const body = await readBody(raw, matchBodyBytes + 1).catch(() => undefined);
  if (!body) {
    reply.hijack();
    return;
  }
  const { method } = request;
  const url = request.originalUrl;
  const result = engine.handle({
    method,
    url,
    headers: request.headers,
    body: body.bytes,
  });
  applyHeaders(engine, request, reply, result);
  const id = engine.log.add(
    {
      method,
      url,
      headers: headerPairs(raw),
      body: body.bytes,
      bodySize: body.size,
    },
    { ...result, headers: sentHeaders(reply) },
  );
  const { timeoutMs = defaultTimeoutMs } = engine.project;
  const finished = await send(reply, result, timeoutMs);
  if (!finished) reply.hijack();
  engine.log.finish(id, {
    durationMs: Math.round(performance.now() - started),
    closedByClient: !finished,
  });
}

function answersPreflight(engine: MockEngine, request: FastifyRequest) {
  const { cors = true } = engine.project;
  return (
    cors &&
    isPreflight(request) &&
    !engine.hasMockFor("OPTIONS", request.originalUrl)
  );
}

function corsFor(
  engine: MockEngine,
  request: FastifyRequest,
): FastifyCorsOptions {
  const { cors = true } = engine.project;
  const preflight = answersPreflight(engine, request);
  if (!cors || (isPreflight(request) && !preflight)) return { origin: false };
  return { origin: true, credentials: true, preflight, methods: corsMethods };
}

function logPreflight(
  engine: MockEngine,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  const id = engine.log.add(
    {
      method: request.method,
      url: request.originalUrl,
      headers: headerPairs(request.raw),
      body: new Uint8Array(),
      bodySize: 0,
    },
    {
      status: reply.statusCode,
      headers: sentHeaders(reply),
      body: undefined,
      fault: undefined,
      stateChange: undefined,
      warnings: [],
    },
  );
  engine.log.finish(id, {
    durationMs: Math.round(reply.elapsedTime),
    closedByClient: false,
  });
}

async function buildApp(engine: MockEngine): Promise<FastifyInstance> {
  const app = Fastify({
    forceCloseConnections: true,
    exposeHeadRoutes: false,
    rewriteUrl: () => "/",
  });
  await app.register(fastifyCors, {
    delegator: (request, done) => done(null, corsFor(engine, request)),
  });
  app.addHook("onSend", async (request, reply) => {
    const { matchHeader: showMatch = true } = engine.project;
    if (showMatch && answersPreflight(engine, request)) {
      reply.header(matchHeaderName, preflightOutcome);
    }
  });
  app.addHook("onResponse", async (request, reply) => {
    if (answersPreflight(engine, request)) logPreflight(engine, request, reply);
  });
  app.addHook("onRequest", async (request, reply) => {
    await answer(engine, request, reply);
    return reply;
  });
  return app;
}

function portError(error: unknown, port: number): unknown {
  const { code } = error as NodeJS.ErrnoException;
  const advice = "เปลี่ยน port ใน mockvia.yaml";
  if (code === "EADDRINUSE") {
    return new EngineError(
      "PORT_IN_USE",
      `port ${port} ถูกโปรแกรมอื่นใช้อยู่ ให้ปิดโปรแกรมนั้นหรือ${advice}`,
    );
  }
  if (code === "EACCES") {
    return new EngineError(
      "PORT_NOT_ALLOWED",
      `ระบบไม่ให้ใช้ port ${port} ให้${advice} เช่น ${defaultPort}`,
    );
  }
  return error;
}

export async function startServer(
  engine: MockEngine,
  port = engine.project.port ?? defaultPort,
): Promise<MockServer> {
  const app = await buildApp(engine);
  try {
    await app.listen({ host, port });
  } catch (error) {
    await app.close();
    throw portError(error, port);
  }
  const address = app.server.address() as AddressInfo;
  return {
    url: `http://${host}:${address.port}`,
    port: address.port,
    close: () => app.close(),
  };
}
