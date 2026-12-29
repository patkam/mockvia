import type { ServerOptions } from "node:http";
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
import { allowsOrigin } from "./cors.js";
import { type MockEngine, matchHeader, type Reply } from "./engine.js";
import { EngineError } from "./engine-error.js";
import { answerByForwarding } from "./forward-answer.js";
import {
  applyHeaders,
  headerPairs,
  matchHeaderName,
  sentHeaders,
} from "./http-headers.js";
import { type LocalServer, listenOn } from "./listen.js";
import { RequestBody } from "./request-body.js";
import { errorResponse } from "./response.js";
import { sessionIn } from "./session-name.js";
import { mockTokenHeader, sameToken } from "./token.js";
import { acceptWebSockets, isWebSocket } from "./upgrade.js";

const httpOptions: ServerOptions & {
  shouldUpgradeCallback: typeof isWebSocket;
} = { shouldUpgradeCallback: isWebSocket };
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

export type MockServer = LocalServer;

export interface MockServerOptions {
  host?: string | undefined;
  token?: string | undefined;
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
      session: sessionIn(request.headers),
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
  return (
    allowsOrigin(engine.project, request.headers.origin) &&
    isPreflight(request) &&
    !engine.hasMockFor("OPTIONS", request.originalUrl)
  );
}

function corsFor(
  engine: MockEngine,
  request: FastifyRequest,
): FastifyCorsOptions {
  const isAllowed = allowsOrigin(engine.project, request.headers.origin);
  const preflight = answersPreflight(engine, request);
  if (!isAllowed || (isPreflight(request) && !preflight)) {
    return { origin: false };
  }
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

async function refuseWithoutToken(
  engine: MockEngine,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const error = new EngineError(
    "UNAUTHORIZED",
    "mock server นี้ต้องใช้ token ให้ส่งใน header X-Mockvia-Token",
  );
  const { status, body, headers } = errorResponse(error);
  applyHeaders(engine, request, reply, { headers, matched: "unauthorized" });
  await reply.code(status).send(body);
}

async function buildApp(
  engine: MockEngine,
  token: string | undefined,
): Promise<FastifyInstance> {
  const forwarder = new Forwarder();
  const app = Fastify({
    http: httpOptions,
    forceCloseConnections: true,
    exposeHeadRoutes: false,
    rewriteUrl: () => "/",
  });
  acceptWebSockets(app.server, engine, token);
  app.addHook("preClose", () => engine.sockets.closeAll());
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
    const given = request.headers[mockTokenHeader]?.toString();
    if (
      token !== undefined &&
      !sameToken(token, given) &&
      !isPreflight(request)
    ) {
      await refuseWithoutToken(engine, request, reply);
      return reply;
    }
    await answer(engine, forwarder, request, reply);
    return reply;
  });
  return app;
}

export async function startServer(
  engine: MockEngine,
  port = engine.project.port ?? defaultPort,
  { host, token }: MockServerOptions = {},
): Promise<MockServer> {
  const app = await buildApp(engine, token);
  return listenOn(app, { host, port }, { name: "port", example: defaultPort });
}
