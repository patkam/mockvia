import type {
  ConnectionsAnswer,
  DriftAnswer,
  Health,
  LogAnswer,
  MatchAnswer,
  OverridesAnswer,
  ReloadAnswer,
  RoutesAnswer,
  SentAnswer,
  SessionsAnswer,
  StateAnswer,
} from "@mockvia/control-client";
import { checkProject, currentDrifts, readReport } from "@mockvia/drift";
import {
  EngineError,
  isEveryAddress,
  isLoopback,
  type LocalServer,
  listenOn,
  localHost,
  type MockEngine,
  type MockSession,
  sameToken,
} from "@mockvia/engine";
import { defaultControlPort } from "@mockvia/schema";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { type Failure, failureOf, toFailure } from "./failures.js";
import { openApiOf } from "./openapi.js";
import type { ControlledProject } from "./project.js";
import {
  driftBody,
  logQuery,
  matchBody,
  observedQuery,
  overrideBody,
  presetBody,
  sendBody,
  sessionQuery,
  stateBody,
  stateResetBody,
} from "./requests.js";

const prefix = "/__mockvia";
const largestBody = 50 * 1024 * 1024;
const longestName = 1000;
const bearer = /^Bearer +(\S+) *$/i;
const ownNames = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

declare module "fastify" {
  interface FastifyContextConfig {
    isSafe?: true;
  }
}

export interface ControlOptions {
  host?: string | undefined;
  token?: string | undefined;
  readOnly?: boolean | undefined;
}

type Named<Name extends string> = { Params: Record<Name, string> };

function refusalOf(
  { headers, method, routeOptions }: FastifyRequest,
  { token, readOnly }: ControlOptions,
): Failure | undefined {
  if (headers.origin !== undefined) {
    return failureOf(
      "NOT_ALLOWED",
      "หน้าเว็บเรียก control API ไม่ได้ ให้เรียกจากโปรแกรมบนเครื่องนี้",
    );
  }
  if (token === undefined && !ownNames.test(headers.host ?? "")) {
    return failureOf("NOT_ALLOWED", "เรียก control API ได้ที่ 127.0.0.1 เท่านั้น");
  }
  const [, given] = bearer.exec(headers.authorization ?? "") ?? [];
  if (token !== undefined && !sameToken(token, given)) {
    return failureOf(
      "UNAUTHORIZED",
      "token ไม่ถูกต้องหรือไม่ได้ส่งมา ให้ส่ง header Authorization: Bearer <token>",
    );
  }
  const isReading = method === "GET" || method === "HEAD";
  return readOnly && !isReading && !routeOptions.config?.isSafe
    ? failureOf(
        "READ_ONLY",
        "server นี้เป็นแบบอ่านอย่างเดียว จึงเปลี่ยน override, state, log และ coverage ไม่ได้",
      )
    : undefined;
}

export function checkExposure({ host = localHost, token }: ControlOptions) {
  if (isLoopback(host) || token !== undefined) return;
  throw new EngineError(
    "TOKEN_REQUIRED",
    `จะเปิดที่ ${host} ให้เครื่องอื่นเข้าได้ ต้องตั้ง token ก่อน ไม่เช่นนั้นใครก็สั่ง mock ได้ ให้ตั้ง MOCKVIA_TOKEN หรือ --token เป็นข้อความสุ่มอย่างน้อย 16 ตัวอักษร เช่นจาก openssl rand -hex 32`,
  );
}

function mockUrlFor(
  { hostname }: FastifyRequest,
  { mockServer, publicUrl }: ControlledProject,
): string {
  if (publicUrl !== undefined) return publicUrl;
  const { host, port, url } = mockServer;
  return isEveryAddress(host) ? `http://${hostname}:${port}` : url;
}

const sessionOf = ({ query }: FastifyRequest) =>
  sessionQuery.parse(query).session;

const overridesOf = (session: MockSession): OverridesAnswer => ({
  overrides: session.overrides,
  activePreset: session.activePreset ?? null,
});

function routesOf(engine: MockEngine, session: MockSession): RoutesAnswer {
  const { overrides, activePreset } = overridesOf(session);
  return {
    routes: engine.mocks.map((mock) => ({
      ...mock,
      override: overrides[mock.id] ?? null,
    })),
    presets: Object.entries(engine.project.presets ?? {}).map(
      ([name, wanted]) => ({ name, overrides: wanted }),
    ),
    activePreset,
  };
}

function addReading(
  app: FastifyInstance,
  project: ControlledProject,
  { readOnly = false }: ControlOptions,
): void {
  const { engine, mockServer, version, problems } = project;
  app.get(
    "/health",
    async (request): Promise<Health> => ({
      status: "ok",
      version,
      project: engine.project.name,
      folder: engine.folder,
      url: mockUrlFor(request, project),
      port: mockServer.port,
      controlPort: request.socket.localPort as number,
      readOnly,
      problems: [...problems()],
    }),
  );
  app.post(
    "/reload",
    { config: { isSafe: true } },
    async (): Promise<ReloadAnswer> => {
      const { warnings, commit = null } = await project.reload();
      return { mocks: engine.mocks.length, commit, warnings: [...warnings] };
    },
  );
  app.get("/openapi.json", async () => openApiOf(version));
  app.get("/routes", async (request) =>
    routesOf(engine, engine.peek(sessionOf(request))),
  );
  app.get("/log", async ({ query }): Promise<LogAnswer> => {
    const {
      after = 0,
      before = Number.POSITIVE_INFINITY,
      route,
      session,
    } = logQuery.parse(query);
    const { entries, lastId, id } = engine.log;
    return {
      entries: entries.filter(
        (entry) =>
          entry.id > after &&
          entry.id < before &&
          (route ?? entry.mock) === entry.mock &&
          (session ?? entry.session) === entry.session,
      ),
      lastId,
      logId: id,
    };
  });
  app.post(
    "/match",
    { config: { isSafe: true } },
    async (asked): Promise<MatchAnswer> => {
      const request = matchBody.parse(asked.body);
      const session = sessionOf(asked);
      return {
        ...engine.match(request, session),
        forwarded: engine.toForward(request, session) !== undefined,
      };
    },
  );
  app.get(
    "/coverage",
    async ({ query }) =>
      engine.peek(observedQuery.parse(query).session).coverage,
  );
  app.get(
    "/sessions",
    async (): Promise<SessionsAnswer> => ({ sessions: engine.sessions.list() }),
  );
}

function addForcing(
  app: FastifyInstance,
  { engine, onChange }: ControlledProject,
): void {
  const change = (
    request: FastifyRequest,
    act: (session: MockSession) => void,
  ): OverridesAnswer => {
    const name = sessionOf(request);
    const session = engine.use(name);
    act(session);
    onChange?.(name === undefined ? "overrides" : "sessions");
    return overridesOf(session);
  };
  const override = "/routes/:route/override";
  app.put<Named<"route">>(override, async (request) => {
    const { response } = overrideBody.parse(request.body);
    return change(request, (session) =>
      session.setOverride(request.params.route, response),
    );
  });
  app.delete<Named<"route">>(override, async (request) =>
    change(request, (session) => session.clearOverride(request.params.route)),
  );
  app.put("/preset", async (request) => {
    const { name } = presetBody.parse(request.body);
    return change(request, (session) => session.applyPreset(name));
  });
  app.post("/reset", async (request) =>
    change(request, (session) => session.resetOverrides()),
  );
}

function addSockets(app: FastifyInstance, { engine }: ControlledProject): void {
  app.get(
    "/ws",
    async ({ query }): Promise<ConnectionsAnswer> => ({
      connections: engine.sockets.list(observedQuery.parse(query).session),
    }),
  );
  app.post<Named<"route">>(
    "/ws/:route/send",
    async ({ params, body, query }): Promise<SentAnswer> => {
      const { connection, response, ...message } = sendBody.parse(body);
      const { session } = observedQuery.parse(query);
      const sent = engine.sockets.send(params.route, {
        response: response ?? { messages: [message] },
        connection,
        session,
      });
      return { sent };
    },
  );
}

function addMemory(
  app: FastifyInstance,
  { engine, onChange }: ControlledProject,
): void {
  app.delete("/log", async ({ query }, reply) => {
    engine.log.clear(observedQuery.parse(query).session);
    return reply.code(204).send();
  });
  app.post("/coverage/start", async ({ query }) => {
    const { session: name } = observedQuery.parse(query);
    const session = engine.use(name);
    session.startCoverage();
    onChange?.(name === undefined ? "coverage" : "sessions");
    return session.coverage;
  });
  const stateChanged = (name: string | undefined) =>
    onChange?.(name === undefined ? "state" : "sessions");
  app.post("/state/reset", async (request, reply) => {
    const { name } = stateResetBody.parse(request.body ?? {});
    const session = sessionOf(request);
    engine.use(session).resetState(name);
    stateChanged(session);
    return reply.code(204).send();
  });
  app.get<Named<"name">>("/state/:name", async (request) => {
    const { name } = request.params;
    const session = engine.peek(sessionOf(request));
    return { name, items: session.readState(name) } satisfies StateAnswer;
  });
  app.put<Named<"name">>("/state/:name", async (request) => {
    const { name } = request.params;
    const { items } = stateBody.parse(request.body);
    const sessionName = sessionOf(request);
    const session = engine.use(sessionName);
    session.writeState(name, items);
    stateChanged(sessionName);
    return { name, items: session.readState(name) } satisfies StateAnswer;
  });
  app.delete<Named<"name">>("/sessions/:name", async ({ params }, reply) => {
    engine.sessions.end(params.name);
    onChange?.("sessions");
    return reply.code(204).send();
  });
}

function addDrift(
  app: FastifyInstance,
  { engine, onChange }: ControlledProject,
): void {
  app.get(
    "/drift",
    async (): Promise<DriftAnswer> => ({
      drifts: currentDrifts(await readReport(engine.folder), engine.mocks),
    }),
  );
  app.post("/drift", async ({ body }): Promise<DriftAnswer> => {
    const { against, route } = driftBody.parse(body ?? {});
    if (route !== undefined) engine.shared.requireMock(route);
    const drifts = await checkProject(engine.loaded, { against, mock: route });
    onChange?.("drift");
    return { drifts };
  });
}

function buildApp(
  project: ControlledProject,
  options: ControlOptions,
): FastifyInstance {
  const app = Fastify({
    bodyLimit: largestBody,
    forceCloseConnections: true,
    routerOptions: { maxParamLength: longestName },
  });
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    "*",
    { parseAs: "string" },
    async (_request: FastifyRequest, text: string) =>
      text === "" ? undefined : JSON.parse(text),
  );
  app.addHook("onRequest", async (request, reply) => {
    const refusal = refusalOf(request, options);
    if (!refusal) return;
    if (refusal.status === 401) reply.header("WWW-Authenticate", "Bearer");
    return reply.code(refusal.status).send(refusal.answer);
  });
  app.setErrorHandler((error, _request, reply) => {
    const { status, answer } = toFailure(error);
    return reply.code(status).send(answer);
  });
  app.setNotFoundHandler(({ method, url }, reply) => {
    const { status, answer } = failureOf(
      "ENDPOINT_NOT_FOUND",
      `control API ไม่มี ${method} ${url} ดูรายการได้ที่ ${prefix}/openapi.json`,
    );
    return reply.code(status).send(answer);
  });
  app.register(
    async (scope) => {
      const parts = [addReading, addForcing, addSockets, addMemory, addDrift];
      for (const add of parts) {
        add(scope, project, options);
      }
    },
    { prefix },
  );
  return app;
}

export async function startControlApi(
  project: ControlledProject,
  port = project.engine.project.controlPort ?? defaultControlPort,
  options: ControlOptions = {},
): Promise<LocalServer> {
  checkExposure(options);
  const { host } = options;
  return listenOn(
    buildApp(project, options),
    { host, port },
    { name: "controlPort", example: defaultControlPort },
  );
}
