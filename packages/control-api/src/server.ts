import type {
  DriftAnswer,
  Health,
  LogAnswer,
  MatchAnswer,
  OverridesAnswer,
  RoutesAnswer,
  StateAnswer,
} from "@mockvia/control-client";
import { checkProject, currentDrifts, readReport } from "@mockvia/drift";
import {
  type LocalServer,
  listenLocally,
  type MockEngine,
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
  overrideBody,
  presetBody,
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

const overridesOf = (engine: MockEngine): OverridesAnswer => ({
  overrides: engine.overrides,
  activePreset: engine.activePreset ?? null,
});

function routesOf(engine: MockEngine): RoutesAnswer {
  const { overrides, activePreset } = overridesOf(engine);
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
  app.get("/routes", async () => routesOf(engine));
  app.get("/log", async ({ query }): Promise<LogAnswer> => {
    const { after = 0, route } = logQuery.parse(query);
    const { entries, lastId } = engine.log;
    return {
      entries: entries.filter(
        ({ id, mock }) => id > after && (route ?? mock) === mock,
      ),
      lastId,
    };
  });
  app.post("/match", async ({ body }): Promise<MatchAnswer> => {
    const request = matchBody.parse(body);
    return {
      ...engine.match(request),
      forwarded: engine.toForward(request) !== undefined,
    };
  });
  app.get("/coverage", async () => engine.coverage);
}

function addForcing(
  app: FastifyInstance,
  { engine, onChange }: ControlledProject,
): void {
  const changed = (): OverridesAnswer => {
    onChange?.("overrides");
    return overridesOf(engine);
  };
  const override = "/routes/:route/override";
  app.put<Named<"route">>(override, async ({ params, body }) => {
    engine.setOverride(params.route, overrideBody.parse(body).response);
    return changed();
  });
  app.delete<Named<"route">>(override, async ({ params }) => {
    engine.clearOverride(params.route);
    return changed();
  });
  app.put("/preset", async ({ body }) => {
    engine.applyPreset(presetBody.parse(body).name);
    return changed();
  });
  app.post("/reset", async () => {
    engine.resetOverrides();
    return changed();
  });
}

function addMemory(
  app: FastifyInstance,
  { engine, onChange }: ControlledProject,
): void {
  app.delete("/log", async (_request, reply) => {
    engine.log.clear();
    return reply.code(204).send();
  });
  app.post("/coverage/start", async () => {
    engine.startCoverage();
    onChange?.("coverage");
    return engine.coverage;
  });
  app.post("/state/reset", async ({ body }, reply) => {
    engine.resetState(stateResetBody.parse(body ?? {}).name);
    onChange?.("state");
    return reply.code(204).send();
  });
  const stateOf = (name: string): StateAnswer => ({
    name,
    items: engine.readState(name),
  });
  app.get<Named<"name">>("/state/:name", async ({ params }) =>
    stateOf(params.name),
  );
  app.put<Named<"name">>("/state/:name", async ({ params, body }) => {
    engine.writeState(params.name, stateBody.parse(body).items);
    onChange?.("state");
    return stateOf(params.name);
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
    if (route !== undefined) engine.requireMock(route);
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
