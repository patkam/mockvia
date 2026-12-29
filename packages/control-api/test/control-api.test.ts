import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { request } from "node:http";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { z } from "zod";
import * as answers from "../src/answers.js";
import { startControlApi } from "../src/index.js";
import { openControl } from "./open-api.js";

const user = (password: string) => ({ username: "user", password });

test("tells which project runs, on which ports and with which problems", async () => {
  const { client, server, control, folder, problems } = await openControl();
  problems.push({ file: "routes/a.yaml", line: 2, message: "ผิด" });
  expect(await client.health()).toEqual({
    status: "ok",
    version: "9.9.9",
    project: "shop",
    folder,
    url: server.url,
    port: server.port,
    controlPort: control.port,
    readOnly: false,
    problems,
  });
});

test("lists every mock with its responses, matchers, default and override", async () => {
  const { client } = await openControl();
  await client.setOverride("login", "ok");
  const { routes, presets, activePreset } = await client.routes();
  const login = routes.find(({ id }) => id === "login");
  expect(login).toMatchObject({
    method: "POST",
    url: "/login",
    default: "failed",
    override: "ok",
    responses: { ok: { body: { token: "abc" } }, failed: { status: 401 } },
    matchers: [{ id: "right", response: "ok" }],
  });
  expect(routes.find(({ id }) => id === "cart")?.override).toBeNull();
  expect(presets).toEqual([
    { name: "ระบบล่ม", overrides: { login: "down", cart: "down" } },
  ]);
  expect(activePreset).toBeNull();
});

test("forces responses and goes back to the matchers", async () => {
  const { client, send, heard } = await openControl();
  const status = async () => (await send("/login", user("1234"))).status;
  await client.setOverride("login", "failed");
  expect(await status()).toBe(401);
  expect((await client.clearOverride("login")).overrides).toEqual({});
  expect(await status()).toBe(200);
  expect(await client.applyPreset("ระบบล่ม")).toEqual({
    overrides: { login: "down", cart: "down" },
    activePreset: { name: "ระบบล่ม", modified: false },
  });
  expect(await status()).toBe(500);
  expect(await client.reset()).toEqual({ overrides: {}, activePreset: null });
  expect(await status()).toBe(200);
  expect(heard).toEqual(["overrides", "overrides", "overrides", "overrides"]);
});

test("an override and a preset take less than 100 ms", async () => {
  const { client } = await openControl();
  await client.health();
  for (const act of [
    () => client.setOverride("login", "failed"),
    () => client.clearOverride("login"),
    () => client.applyPreset("ระบบล่ม"),
  ]) {
    const times: number[] = [];
    for (let round = 0; round < 5; round++) {
      const started = performance.now();
      await act();
      times.push(performance.now() - started);
    }
    expect(Math.min(...times)).toBeLessThan(100);
  }
});

test("match tells the result of each group and each row", async () => {
  const { client } = await openControl({
    "routes/typed.yaml": `id: typed
method: GET
url: /typed
responses: { ok: {} }
matchers:
  - id: vip
    groups:
      - any:
          - { query: type, is: { not: x } }
          - { all: [{ query: type, is: x }, { header: X-A, is: 1 }] }
    response: ok
`,
  });
  const answer = await client.match({ method: "GET", url: "/typed?type=x" });
  expect(answers.match.parse(answer)).toEqual(answer);
  expect(answer.tried).toMatchObject([
    {
      id: "vip",
      matched: false,
      conditions: [
        {
          match: "any",
          matched: false,
          conditions: [
            { name: "type", is: { not: "x" }, matched: false },
            {
              match: "all",
              conditions: [
                { name: "type", matched: true },
                { name: "X-A", matched: false, message: "ไม่มีใน request" },
              ],
            },
          ],
        },
      ],
    },
  ]);
});

test("the log is read from a point, by mock, and cleared", async () => {
  const { client, send } = await openControl();
  await send("/login", user("1234"));
  const { lastId } = await client.log();
  await send("/login", user("no"));
  await send("/cart", { id: "b" });
  const { entries } = await client.log({ after: lastId, route: "login" });
  expect(entries).toMatchObject([
    { mock: "login", outcome: "default", response: "failed", status: 401 },
  ]);
  expect((await client.log({ after: lastId })).entries).toHaveLength(2);
  await client.clearLog();
  expect(await client.log()).toMatchObject({
    entries: [],
    lastId: lastId + 2,
  });
});

test.each([
  ["POST", "/login", user("1234")],
  ["POST", "/login?x=1", user("no")],
  ["POST", "/cart", { id: "z" }],
  ["GET", "/none", undefined],
])("a tried %s %s is chosen like a real one", async (method, url, body) => {
  const { client, server } = await openControl();
  const text = body && JSON.stringify(body);
  const { forwarded, params, ...tried } = await client.match({
    method,
    url,
    ...(text !== undefined && { body: text }),
  });
  expect((await client.log()).entries).toEqual([]);
  expect((await client.readState("cart")).items).toEqual([{ id: "a" }]);
  await fetch(`${server.url}${url}`, { method, body: text ?? null });
  const { entries } = await client.log();
  expect(entries[0]).toMatchObject(tried);
  expect([forwarded, params]).toEqual([false, {}]);
});

test("a request without a mock is said to go to the real API", async () => {
  const { client } = await openControl({
    "mockvia.yaml": "name: a\nproxy: { target: 'http://127.0.0.1:1' }\n",
  });
  expect(await client.match({ method: "GET", url: "/none" })).toMatchObject({
    outcome: "no-mock",
    forwarded: true,
  });
});

test("coverage shows the wires that no request used", async () => {
  const { client, send, heard } = await openControl();
  await send("/login", user("no"));
  await client.startCoverage();
  await send("/login", user("1234"));
  const { mocks } = await client.coverage();
  expect(mocks.find(({ mock }) => mock === "login")?.wires).toEqual([
    { matcher: "right", response: "ok", count: 1 },
    { matcher: null, response: "failed", count: 0 },
  ]);
  expect(heard).toEqual(["coverage"]);
});

test("state is read, replaced and reset", async () => {
  const { client, heard } = await openControl();
  const items = [{ id: "b" }, { id: "c", tags: [1, null] }];
  expect(await client.writeState("cart", items)).toEqual({
    name: "cart",
    items,
  });
  await client.resetState("cart");
  expect((await client.readState("cart")).items).toEqual([{ id: "a" }]);
  await client.writeState("cart", []);
  await client.resetState();
  expect((await client.readState("cart")).items).toEqual([{ id: "a" }]);
  expect(heard).toEqual(["state", "state", "state", "state"]);
});

test("each session is controlled apart from the others and the shared part", async () => {
  const { client, server, heard } = await openControl();
  const [a, b] = [client.withSession("a"), client.withSession("b")];
  const status = async (session?: string) => {
    const reply = await fetch(`${server.url}/login`, {
      method: "POST",
      body: JSON.stringify(user("1234")),
      headers: session === undefined ? {} : { "X-Mockvia-Session": session },
    });
    return reply.status;
  };
  const all = () => Promise.all([status("a"), status("b"), status()]);
  await a.setOverride("login", "failed");
  await b.applyPreset("ระบบล่ม");
  expect(await all()).toEqual([401, 500, 200]);
  await client.reset();
  await b.clearOverride("login");
  expect(await all()).toEqual([401, 200, 200]);
  expect((await a.reset()).overrides).toEqual({});
  await a.setOverride("login", "down");
  const overrideIn = async (asked: typeof client) =>
    (await asked.routes()).routes.find(({ id }) => id === "login")?.override;
  expect(await overrideIn(a)).toBe("down");
  expect(await overrideIn(client)).toBeNull();
  const sample = { method: "POST", url: "/login" };
  expect((await a.match(sample)).response).toBe("down");
  expect((await client.match(sample)).response).toBe("failed");
  const headers = { "X-Mockvia-Session": "a" };
  expect((await client.match({ ...sample, headers })).response).toBe("down");

  await a.writeState("cart", []);
  expect((await a.readState("cart")).items).toEqual([]);
  expect((await b.readState("cart")).items).toEqual([{ id: "a" }]);
  expect((await client.readState("cart")).items).toEqual([{ id: "a" }]);
  await a.resetState();
  expect((await a.readState("cart")).items).toEqual([{ id: "a" }]);

  expect((await a.log()).entries.map(({ session }) => session)).toEqual([
    "a",
    "a",
  ]);
  expect((await client.log()).entries).toHaveLength(6);
  const used = async (asked: typeof client) =>
    (await asked.coverage()).mocks
      .find(({ mock }) => mock === "login")
      ?.wires.map(({ count }) => count);
  expect(await used(b)).toEqual([1, 0]);
  expect(await used(client)).toEqual([3, 0]);
  await b.startCoverage();
  expect(await used(b)).toEqual([0, 0]);
  await a.clearLog();
  expect((await client.log()).entries).toHaveLength(4);
  expect(new Set(heard)).toEqual(new Set(["sessions", "overrides"]));
  expect(heard.filter((change) => change === "overrides")).toHaveLength(1);
});

test("sessions are listed and ended", async () => {
  const { client, ask } = await openControl();
  await client.withSession("a").applyPreset("ระบบล่ม");
  const { sessions } = answers.sessions.parse(
    await (await ask("sessions")).json(),
  );
  expect(sessions).toMatchObject([
    {
      name: "a",
      overrides: { login: "down", cart: "down" },
      activePreset: { name: "ระบบล่ม", modified: false },
      state: { cart: 1 },
    },
  ]);
  await client.endSession("a");
  await client.endSession("a");
  expect(await client.sessions()).toEqual({ sessions: [] });
});

test("the OpenAPI document names the calls that take a session", async () => {
  const { ask } = await openControl();
  const { paths } = await (await ask("openapi.json")).json();
  const without = Object.entries<Record<string, { parameters?: unknown }>>(
    paths,
  ).flatMap(([path, methods]) =>
    Object.entries(methods)
      .filter(
        ([, { parameters }]) =>
          !JSON.stringify(parameters ?? []).includes('"session"'),
      )
      .map(([method]) => `${method} ${path}`),
  );
  expect(without).toEqual([
    "get /health",
    "post /reload",
    "get /sessions",
    "delete /sessions/{name}",
    "get /drift",
    "post /drift",
    "get /openapi.json",
  ]);
});

test("drift is checked, and the last result is read later", async () => {
  const { client, folder, heard } = await openControl({
    "mockvia.yaml": "name: a\nopenapi: api.json\n",
    "api.json": JSON.stringify({ openapi: "3.0.3", paths: {} }),
  });
  expect(await client.drift()).toEqual({ drifts: [] });
  const { drifts } = await client.checkDrift({ route: "login" });
  expect(drifts).toHaveLength(3);
  expect(drifts[0]).toMatchObject({
    mock: "login",
    against: "openapi",
    check: { result: "changed" },
  });
  expect(await client.drift()).toEqual({ drifts });
  expect((await client.checkDrift()).drifts).toHaveLength(5);
  expect(heard).toEqual(["drift", "drift"]);
  await writeFile(join(folder, "api.json"), "{}");
  await expect(client.checkDrift()).rejects.toMatchObject({
    code: "PROJECT_PROBLEM",
    status: 422,
    problems: [{ file: join(folder, "api.json") }],
  });
});

test.each([
  ["ROUTE_NOT_FOUND", 404, "PUT", "routes/logn/override", { response: "ok" }],
  ["ROUTE_NOT_FOUND", 404, "DELETE", "routes/none/override", undefined],
  ["ROUTE_NOT_FOUND", 404, "POST", "drift", { route: "none" }],
  [
    "RESPONSE_NOT_FOUND",
    404,
    "PUT",
    "routes/login/override",
    { response: "o" },
  ],
  ["PRESET_NOT_FOUND", 404, "PUT", "preset", { name: "none" }],
  ["STATE_NOT_FOUND", 404, "GET", "state/none", undefined],
  ["STATE_ITEM_INVALID", 400, "PUT", "state/cart", { items: [{ id: {} }] }],
  ["ENDPOINT_NOT_FOUND", 404, "GET", "none", undefined],
  ["INVALID_REQUEST", 400, "PUT", "preset", { nam: "x" }],
  ["INVALID_REQUEST", 400, "PUT", "preset", undefined],
  ["INVALID_REQUEST", 400, "GET", "log?after=x", undefined],
  ["INVALID_REQUEST", 400, "GET", "log?afer=1", undefined],
  ["INVALID_REQUEST", 400, "POST", "reset?session=", undefined],
  ["INVALID_REQUEST", 400, "GET", "log?session=%E0%B8%81", undefined],
  ["INVALID_REQUEST", 400, "GET", "routes?session=a&session=b", undefined],
  ["PROJECT_PROBLEM", 422, "POST", "drift", undefined],
  ["PROJECT_PROBLEM", 422, "POST", "drift", { against: "live" }],
])("%s (%i) for %s %s %j", async (code, status, method, path, body) => {
  const { ask } = await openControl();
  const reply = await ask(path, {
    method,
    ...(body && { body: JSON.stringify(body) }),
  });
  expect(reply.status).toBe(status);
  const { error } = answers.failure.parse(await reply.json());
  expect(error.code).toBe(code);
  expect(error.message).toMatch(/\p{Script=Thai}/u);
});

test("a body that is not JSON is refused", async () => {
  const { ask } = await openControl();
  const reply = await ask("preset", { method: "PUT", body: "{x" });
  expect(await reply.json()).toEqual({
    error: { code: "INVALID_REQUEST", message: "body ต้องเป็น JSON" },
  });
});

test("a failure of our own answers 500", async () => {
  const { ask, server } = await openControl();
  server.engine.shared.resetOverrides = () => {
    throw new Error("boom");
  };
  const reply = await ask("reset", { method: "POST" });
  expect(reply.status).toBe(500);
  expect(await reply.json()).toEqual({
    error: { code: "INTERNAL", message: "boom" },
  });
});

test("pages in a browser and other host names are refused", async () => {
  const { ask, control, server } = await openControl();
  server.engine.shared.setOverride("login", "down");
  const page = await ask("reset", {
    method: "POST",
    headers: { Origin: "http://127.0.0.1:5173" },
  });
  expect(page.status).toBe(403);
  const rebound = request(`${control.url}/__mockvia/log`, {
    headers: { Host: "evil.example" },
  }).end();
  const [reply] = await once(rebound, "response");
  reply.resume();
  expect(reply.statusCode).toBe(403);
  expect(server.engine.shared.overrides).toEqual({ login: "down" });
});

test("other machines cannot connect", async () => {
  const { control } = await openControl();
  const outside = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .find(({ family, internal }) => family === "IPv4" && !internal);
  if (!outside) return;
  const url = `http://${outside.address}:${control.port}/__mockvia/health`;
  await expect(fetch(url)).rejects.toThrow();
});

test("a taken port is named with the setting to change", async () => {
  const { server, control } = await openControl();
  const project = {
    engine: server.engine,
    mockServer: server,
    version: "1",
    problems: () => [],
    reload: async () => ({ warnings: [] }),
  };
  await expect(startControlApi(project, control.port)).rejects.toMatchObject({
    code: "PORT_IN_USE",
    message: expect.stringContaining("controlPort"),
  });
});

test("the OpenAPI document describes what is really answered", async () => {
  const { ask, send } = await openControl({
    "mockvia.yaml": "name: a\nopenapi: api.json\n",
    "api.json": JSON.stringify({ openapi: "3.0.3", paths: {} }),
  });
  await send("/cart", { id: "b" });
  await send("/login", {});
  await ask("drift", { method: "POST" });
  const checks: [string, z.ZodType][] = [
    ["health", answers.health],
    ["routes", answers.routes],
    ["log", answers.log],
    ["coverage", answers.coverage],
    ["state/cart", answers.state],
    ["drift", answers.drift],
  ];
  for (const [path, schema] of checks) {
    const answer = await (await ask(path)).json();
    expect(schema.safeParse(answer).error, path).toBeUndefined();
  }
  const reset = await ask("reset", { method: "POST" });
  answers.overridesNow.parse(await reset.json());
  const match = await ask("match", {
    method: "POST",
    body: JSON.stringify({ method: "POST", url: "/login" }),
  });
  answers.match.parse(await match.json());
});

test("GraphQL operations are named in the match, the log and the coverage", async () => {
  const { client, send, ask } = await openControl({
    "routes/get-user.yaml": `schemaVersion: 2
id: get-user
method: POST
url: /graphql
graphql: { type: query, operation: GetUser }
default: ok
responses: { ok: { body: { data: { user: { id: "1" } } } } }
`,
  });
  const query = "query GetUser { user { id } }";
  await send("/graphql", { query });
  const graphql = { type: "query", name: "GetUser", fields: ["user"] };
  const { entries } = await client.log();
  expect(entries).toMatchObject([{ mock: "get-user", graphql }]);
  const headers = { "Content-Type": "application/json" };
  const body = JSON.stringify({ query });
  const sent = { method: "POST", url: "/graphql", headers, body };
  expect(await client.match(sent)).toMatchObject({ mock: "get-user", graphql });
  answers.log.parse(await (await ask("log")).json());
  answers.coverage.parse(await (await ask("coverage")).json());
  answers.routes.parse(await (await ask("routes")).json());
  answers.match.parse(await client.match(sent));
  const { mocks } = await client.coverage();
  expect(mocks.find(({ mock }) => mock === "get-user")).toMatchObject({
    graphql: { type: "query", operation: "GetUser" },
    wires: [{ matcher: null, count: 1 }],
  });
});
