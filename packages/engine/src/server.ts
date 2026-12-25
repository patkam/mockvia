import type { AddressInfo } from "node:net";
import fastifyCors, { type FastifyCorsOptions } from "@fastify/cors";
import { Forwarder } from "@mockvia/proxy";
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
import { answerByForwarding } from "./forward-answer.js";
import {
  applyHeaders,
  headerPairs,
  matchHeaderName,
  sentHeaders,
} from "./http-headers.js";
import { RequestBody } from "./request-body.js";

const host = "127.0.0.1";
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
  forwarder: Forwarder,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const started = performance.now();
  const { matchBodyBytes = defaultMatchBodyBytes } = engine.project;
  const { raw } = request;
  const gone = () => {
    reply.hijack();
  };
  const body = await RequestBody.start(raw, matchBodyBytes + 1).catch(gone);
  if (!body) return;
  const { method } = request;
  const url = request.originalUrl;
  const received = {
    method,
    url,
    headers: request.headers,
    body: body.bytes,
  };
  const match = engine.toForward(received);
  const { proxy } = engine.project;
  if (match && proxy) {
    await answerByForwarding({
      engine,
      forwarder,
      proxy,
      match,
      request,
      reply,
      body,
    });
    return;
  }
  const isWhole = await body.drain().then(() => true, gone);
  if (!isWhole) return;
  const result = engine.handle(received);
  const matched = matchHeader(result.match);
  applyHeaders(engine, request, reply, { ...result, matched });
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
  const forwarder = new Forwarder();
  const app = Fastify({
    forceCloseConnections: true,
    exposeHeadRoutes: false,
    rewriteUrl: () => "/",
  });
  app.addHook("onClose", () => forwarder.close());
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
    await answer(engine, forwarder, request, reply);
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
