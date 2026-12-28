import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type ControlOptions, startControlApi } from "@mockvia/control-api";
import { startProject } from "@mockvia/engine";
import { afterEach, expect, it } from "vitest";
import { folder, openHost, shopFiles } from "./open-host.js";

const token = "a-token-for-the-team";
const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

async function deploy(options: ControlOptions = {}, port = 0) {
  const path = await folder(shopFiles);
  const server = await startProject(path, {
    settings: { port: 0 },
    isWatched: false,
  });
  const control = await startControlApi(
    {
      engine: server.engine,
      mockServer: server,
      version: "1.2.3",
      problems: () => [],
      reload: async () => ({
        warnings: await server.reload(),
        commit: "abcdef123",
      }),
    },
    port,
    { token, ...options },
  );
  const close = async () => {
    await control.close();
    await server.close();
  };
  cleanups.push(close);
  const send = (session?: string, user = "ann") =>
    fetch(`${server.url}/login`, {
      method: "POST",
      headers: session === undefined ? {} : { "X-Mockvia-Session": session },
      body: JSON.stringify({ user }),
    });
  return { url: control.url, team: server, send, folder: path, close };
}

async function connect(options?: ControlOptions) {
  const deployed = await deploy(options);
  const { url: path } = deployed;
  const host = await openHost();
  expect(await host.client.call("project.read", { path })).toEqual({
    path,
    state: "notConnected",
    problems: [],
  });
  const opened = await host.client.call("remote.open", { path, token });
  return { ...deployed, ...host, path, opened };
}

it("shows a deployed server as a project", async () => {
  const { opened, path, team, folder: folderOnServer } = await connect();
  expect(opened).toMatchObject({
    path,
    state: "ready",
    project: { name: "shop", presets: { down: { login: "failed" } } },
    mocks: [{ id: "add" }, { id: "login" }],
    overrides: {},
    preset: null,
    server: { url: team.url, port: team.port },
    remote: {
      url: path,
      version: "1.2.3",
      folder: folderOnServer,
      readOnly: false,
    },
  });
  expect(JSON.stringify(opened)).not.toContain(token);
});

it("changes overrides, presets, coverage and sessions of the server", async () => {
  const { client, path, ready, events, send, team } = await connect();
  await client.call("override.set", { path, mock: "login", response: "ok" });
  expect((await ready(path)).overrides).toEqual({ login: "ok" });
  expect(events).toContainEqual({ type: "projectChanged", path });
  await client.call("override.set", { path, mock: "login", response: null });
  expect((await ready(path)).overrides).toEqual({});
  await client.call("preset.apply", { path, name: "down" });
  expect((await ready(path)).preset).toEqual({ name: "down", modified: false });
  expect((await send()).status).toBe(401);
  await client.call("override.reset", { path });
  expect((await ready(path)).preset).toBeNull();

  await send("ann-test");
  const { mocks } = await client.call("coverage.read", { path });
  expect(mocks.find(({ mock }) => mock === "login")?.overrides).toEqual([
    { response: "failed", count: 1 },
  ]);
  await client.call("coverage.start", { path });
  expect(team.engine.shared.coverage.mocks[1]?.overrides).toEqual([]);

  const sessions = await client.call("sessions.read", { path });
  expect(sessions).toMatchObject([{ name: "ann-test" }]);
  const state = { path, name: "cart" };
  expect(await client.call("state.read", state)).toEqual([{ id: "a" }]);
  expect(
    await client.call("state.read", { ...state, session: "ann-test" }),
  ).toEqual([{ id: "a" }]);
  await client.call("sessions.end", { path, name: "ann-test" });
  expect(await client.call("sessions.read", { path })).toEqual([]);
});

it("reads only the new part of the log", async () => {
  const { client, path, send, team } = await connect();
  const users = async () =>
    (await client.call("log.read", { path })).map(({ session, body }) => [
      session,
      JSON.parse(body.text).user,
    ]);
  expect(await users()).toEqual([]);
  await send("one", "ann");
  await send("two", "bob");
  expect(await users()).toEqual([
    ["one", "ann"],
    ["two", "bob"],
  ]);
  await send(undefined, "cat");
  expect(await users()).toHaveLength(3);
  expect(await users()).toHaveLength(3);

  const to = join(await folder(), "team.har");
  await client.call("log.export", { path, to });
  expect(JSON.parse(await readFile(to, "utf8")).log.entries).toHaveLength(3);

  team.engine.log.clear("one");
  expect(await users()).toEqual([
    ["two", "bob"],
    [undefined, "cat"],
  ]);
  await client.call("log.clear", { path });
  expect(team.engine.log.entries).toEqual([]);
  expect(await users()).toEqual([]);
});

it("reads an entry again until it is finished", async () => {
  const { client, path, team } = await connect();
  const { log } = team.engine;
  const add = () =>
    log.add(
      {
        method: "GET",
        url: "/",
        headers: [],
        body: Buffer.from(""),
        bodySize: 0,
      },
      {
        status: 200,
        headers: [],
        body: "",
        fault: undefined,
        stateChange: undefined,
        warnings: [],
      },
    );
  const times = async () =>
    (await client.call("log.read", { path })).map(
      ({ durationMs }) => durationMs,
    );
  const first = add();
  const second = add();
  log.finish(second, { durationMs: 2, closedByClient: false });
  expect(await times()).toEqual([undefined, 2]);
  log.finish(first, { durationMs: 1, closedByClient: false });
  expect(await times()).toEqual([1, 2]);
});

it("loads the mocks again after a push", async () => {
  const { client, path, folder: folderOnServer, ready } = await connect();
  const file = join(folderOnServer, "mockvia.yaml");
  await writeFile(file, "name: shop 2\n");
  expect((await ready(path)).project.name).toBe("shop");
  expect(await client.call("remote.reload", { path })).toEqual({
    mocks: 2,
    commit: "abcdef123",
  });
  expect((await ready(path)).project.name).toBe("shop 2");
  await writeFile(file, "name: 1\n");
  await expect(client.call("remote.reload", { path })).rejects.toMatchObject({
    reason: "problems",
    problems: [{ file }],
  });
});

it("cannot edit files of the server, or change a read-only one", async () => {
  const { client, path, opened } = await connect({ readOnly: true });
  expect(opened).toMatchObject({ remote: { readOnly: true } });
  await expect(
    client.call("mock.delete", { path, id: "login" }),
  ).rejects.toMatchObject({
    reason: "refused",
    message: expect.stringContaining("push"),
  });
  await expect(client.call("override.reset", { path })).rejects.toMatchObject({
    reason: "refused",
    message: expect.stringContaining("ดูอย่างเดียว"),
  });
  await expect(
    client.call("state.read", { path, name: "none" }),
  ).rejects.toMatchObject({ reason: "refused" });
});

it("says why a server cannot be used, and works again when it can", async () => {
  const { client, path, url, close } = await connect();
  const stateOf = async (server: string, given: string | null) =>
    (await client.call("remote.open", { path: server, token: given })).state;
  expect(await stateOf(path, null)).toBe("unauthorized");
  expect(await stateOf(path, "another-token-for-it")).toBe("unauthorized");
  await expect(client.call("log.read", { path })).rejects.toThrow(/token/);
  expect(await stateOf(path, token)).toBe("ready");

  await close();
  expect((await client.call("project.read", { path })).state).toBe(
    "unreachable",
  );
  await expect(client.call("sessions.read", { path })).rejects.toMatchObject({
    reason: "refused",
    message: expect.stringContaining(path),
  });
  await deploy({}, Number(new URL(url).port));
  expect((await client.call("project.read", { path })).state).toBe("ready");

  await client.call("project.close", { path });
  expect((await client.call("project.read", { path })).state).toBe(
    "notConnected",
  );
  await expect(client.call("log.read", { path })).rejects.toThrow(/ยังไม่ได้ต่อ/);

  const other = createServer((_, reply) => reply.end("<html>"));
  await new Promise<void>((done) => other.listen(0, "127.0.0.1", done));
  cleanups.push(() => other.close());
  const { port } = other.address() as AddressInfo;
  expect(await stateOf(`http://127.0.0.1:${port}`, null)).toBe("notMockvia");
});
