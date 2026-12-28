import type {
  DriftAnswer,
  Health,
  LogAnswer,
  MatchAnswer,
  OverridesAnswer,
  RoutesAnswer,
  SessionsAnswer,
  StateAnswer,
} from "@mockvia/control-client";
import { checkProject, currentDrifts, readReport } from "@mockvia/drift";
import {
  type LocalServer,
  listenLocally,
  type MockEngine,
  type MockSession,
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
  sessionQuery,
  stateBody,
  stateResetBody,
} from "./requests.js";

const prefix = "/__mockvia";
const largestBody = 50 * 1024 * 1024;
const longestName = 1000;
const ownNames = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

type Named<Name extends string> = { Params: Record<Name, string> };

function refusalOf({ headers }: FastifyRequest): Failure | undefined {
  if (headers.origin !== undefined) {
    return failureOf(
      "NOT_ALLOWED",
      "หน้าเว็บเรียก control API ไม่ได้ ให้เรียกจากโปรแกรมบนเครื่องนี้",
    );
  }
  return ownNames.test(headers.host ?? "")
    ? undefined
    : failureOf("NOT_ALLOWED", "เรียก control API ได้ที่ 127.0.0.1 เท่านั้น");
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
  { engine, mockServer, version, problems }: ControlledProject,
): void {
  app.get(
    "/health",
    async ({ socket }): Promise<Health> => ({
      status: "ok",
      version,
      project: engine.project.name,
      folder: engine.folder,
      url: mockServer.url,
      port: mockServer.port,
      controlPort: socket.localPort as number,
      problems: [...problems()],
    }),
  );
  app.get("/openapi.json", async () => openApiOf(version));
  app.get("/routes", async (request) =>
    routesOf(engine, engine.peek(sessionOf(request))),
  );
  app.get("/log", async ({ query }): Promise<LogAnswer> => {
    const { after = 0, route, session } = logQuery.parse(query);
    const { entries, lastId } = engine.log;
    return {
      entries: entries.filter(
        (entry) =>
          entry.id > after &&
          (route ?? entry.mock) === entry.mock &&
          (session ?? entry.session) === entry.session,
      ),
      lastId,
    };
  });
  app.post("/match", async (asked): Promise<MatchAnswer> => {
    const request = matchBody.parse(asked.body);
    const session = sessionOf(asked);
    return {
      ...engine.match(request, session),
      forwarded: engine.toForward(request, session) !== undefined,
    };
  });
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

function buildApp(project: ControlledProject): FastifyInstance {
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
    const refusal = refusalOf(request);
    if (refusal) return reply.code(refusal.status).send(refusal.answer);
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
      for (const add of [addReading, addForcing, addMemory, addDrift]) {
        add(scope, project);
      }
    },
    { prefix },
  );
  return app;
}

export function startControlApi(
  project: ControlledProject,
  port = project.engine.project.controlPort ?? defaultControlPort,
): Promise<LocalServer> {
  return listenLocally(buildApp(project), port, {
    name: "controlPort",
    example: defaultControlPort,
  });
}
