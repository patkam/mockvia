import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { folder, openHost, shopFiles } from "./open-host.js";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const undo of cleanups.splice(0)) undo();
});

const user = (properties: object, required: string[] = []) => ({
  200: {
    content: {
      "application/json": {
        schema: { type: "object", properties, required },
      },
    },
  },
});
const name = { type: "string", example: "Ann" };
const age = { type: "integer", example: 20 };

const api = (responses: object) =>
  JSON.stringify({
    openapi: "3.0.3",
    info: { title: "Shop", version: "1" },
    servers: [{ url: "https://api.test/v1" }],
    paths: {
      "/login": { post: { responses: { 200: { description: "In" } } } },
      "/user": { get: { responses } },
    },
  });

async function openShop(more: Record<string, string> = {}) {
  const host = await openHost();
  const path = await folder({
    ...shopFiles,
    "api.json": api(user({ name })),
    ...more,
  });
  const read = (file: string) => readFile(join(path, file), "utf8");
  const write = (file: string, text: string) =>
    writeFile(join(path, file), text);
  return { ...host, path, read, write };
}

it("previews a file, then adds new mocks and replaces the chosen ones", async () => {
  const { client, path, read, ready } = await openShop();
  const location = "api.json";
  const withBase = await client.call("import.read", { path, location });
  expect(withBase).toMatchObject({ basePath: "/v1", usesBasePath: true });
  expect(withBase.mocks.map(({ replaces }) => replaces)).toEqual([null, null]);

  const preview = await client.call("import.read", {
    path,
    location,
    usesBasePath: false,
  });
  expect(preview.mocks.map(({ replaces }) => replaces)).toEqual([
    "login",
    null,
  ]);
  expect((await ready(path)).mocks).toHaveLength(2);

  const mocks = preview.mocks.map(({ mock }) => mock);
  expect(await client.call("import.save", { path, mocks })).toEqual({
    added: ["get-user"],
    replaced: ["login"],
    changedPresets: ["down"],
  });
  expect(await read("routes/login.yaml")).not.toContain("failed");
  expect((await ready(path)).mocks).toHaveLength(3);

  const again = await client.call("import.save", { path, mocks });
  expect(again).toMatchObject({ added: [], replaced: ["login", "get-user"] });
  expect((await ready(path)).mocks).toHaveLength(3);
});

it("leaves out the base path that the real API URL already has", async () => {
  const { client, path } = await openShop();
  await client.call("proxy.save", {
    path,
    changes: { target: "https://api.test/v1/" },
  });
  const read = await client.call("import.read", { path, location: "api.json" });
  expect(read.usesBasePath).toBe(false);
});

it("explains a file that cannot be imported", async () => {
  const { client, path } = await openShop();
  await expect(
    client.call("import.read", { path, location: "none.json" }),
  ).rejects.toMatchObject({ reason: "problems", problems: [{}] });
});

it("finds a mock that is out of date and fixes it", async () => {
  const { client, events, path, read, write, ready } = await openShop({
    "routes/user.yaml":
      "id: user\nmethod: GET\nurl: /user\ndefault: ok\nresponses: { ok: { body: { name: Bob } } }\n",
  });
  expect(await client.call("drift.read", { path })).toEqual([]);
  const check = (mock?: string) =>
    client.call("drift.check", { path, against: "openapi", mock });
  await expect(check()).rejects.toMatchObject({ reason: "problems" });

  const setSource = (openapi: string | null) =>
    client.call("project.update", { path, changes: { openapi } });
  await setSource(join(path, "api.json"));
  expect(await read("mockvia.yaml")).toContain("openapi: api.json");
  await client.call("project.update", { path, changes: { cors: false } });
  expect((await ready(path)).project.openapi).toBe("api.json");

  expect(await check("user")).toMatchObject([{ check: { result: "same" } }]);
  await write("api.json", api(user({ name, age }, ["age"])));
  events.length = 0;
  expect(await check()).toHaveLength(4);
  expect(events).toContainEqual({ type: "projectChanged", path });
  const drifts = await client.call("drift.read", { path });
  expect(drifts.find(({ mock }) => mock === "user")).toMatchObject({
    response: "ok",
    against: "openapi",
    check: { result: "changed", changes: [{ kind: "added", path: "age" }] },
  });

  const { mock } = await client.call("drift.propose", {
    path,
    mock: "user",
    response: "ok",
    against: "openapi",
    way: "fill",
    keepSecrets: false,
  });
  const base = (await ready(path)).mocks.find(({ id }) => id === "user");
  await client.call("mock.save", { path, mock, base: base ?? null });
  expect(await read("routes/user.yaml")).toMatch(/name: Bob.*age: 20/s);
  expect(await check("user")).toMatchObject([{ check: { result: "same" } }]);

  await setSource("https://api.test/openapi.json");
  expect(await read("mockvia.yaml")).toContain("https://api.test/openapi.json");
  await setSource(null);
  expect(await read("mockvia.yaml")).not.toContain("openapi");
});

it("compares with the real API", async () => {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.end('{"name":"Ann","email":"a@b.c"}');
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  const { client, path } = await openShop({
    "routes/user.yaml":
      "id: user\nmethod: GET\nurl: /user\ndefault: ok\nresponses: { ok: { body: { name: Bob } } }\n",
  });
  const target = `http://127.0.0.1:${port}`;
  await client.call("proxy.save", { path, changes: { target } });
  const drifts = await client.call("drift.check", {
    path,
    against: "live",
    mock: "user",
  });
  expect(drifts).toMatchObject([
    { check: { changes: [{ kind: "added", path: "email" }] } },
  ]);
});

it("keeps the GraphQL schema inside the project and checks it on its own", async () => {
  const { client, path, read } = await openShop({
    "shop.graphql": "type Query { me: String }",
  });
  const preview = await client.call("import.read", {
    path,
    location: "shop.graphql",
    graphql: { url: "/api" },
  });
  expect(preview).toMatchObject({ kind: "graphql", graphql: { url: "/api" } });
  const mocks = preview.mocks.map(({ mock }) => mock);
  await client.call("import.save", { path, mocks });
  const graphql = join(path, "shop.graphql");
  await client.call("project.update", { path, changes: { graphql } });
  expect(await read("mockvia.yaml")).toContain("graphql: shop.graphql");
  const drifts = await client.call("drift.check", {
    path,
    against: "openapi",
    mock: "query-me",
  });
  expect(drifts).toMatchObject([
    { mock: "query-me", check: { result: "same" } },
  ]);
  await client.call("project.update", { path, changes: { graphql: null } });
  expect(await read("mockvia.yaml")).not.toContain("graphql");
});
