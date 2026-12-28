import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { ControlClient } from "@mockvia/control-client";
import { expect, it, vi } from "vitest";
import { folder, openHost, shopFiles } from "./open-host.js";

const portTaker = async () => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

async function freePort() {
  const { port, close } = await portTaker();
  await close();
  return port;
}

async function openShop(controlPort: number) {
  const host = await openHost();
  const path = await folder({
    ...shopFiles,
    "mockvia.yaml": `${shopFiles["mockvia.yaml"]}port: ${await freePort()}\ncontrolPort: ${controlPort}\n`,
  });
  await host.client.call("project.read", { path });
  return { ...host, path };
}

it("opens the control API with the mock server and closes both", async () => {
  const controlPort = await freePort();
  const { client, path, ready } = await openShop(controlPort);
  const api = new ControlClient(`http://127.0.0.1:${controlPort}`);
  await expect(api.health()).rejects.toMatchObject({ code: "UNREACHABLE" });
  await client.call("server.start", { path });
  const { control, server } = await ready(path);
  expect(control).toEqual({ port: controlPort, url: api.url });
  expect(await api.health()).toMatchObject({
    version: "9.9.9",
    project: "shop",
    folder: path,
    port: server?.port,
    problems: [],
  });
  await client.call("server.stop", { path });
  await expect(api.health()).rejects.toMatchObject({ code: "UNREACHABLE" });
  expect((await ready(path)).control).toBeNull();
});

it("shows in the app what was changed through the control API", async () => {
  const controlPort = await freePort();
  const { client, path, events, ready } = await openShop(controlPort);
  await client.call("server.start", { path });
  const api = new ControlClient(`http://127.0.0.1:${controlPort}`);
  events.length = 0;
  await api.applyPreset("down");
  await api.writeState("cart", []);
  await api.startCoverage();
  await vi.waitFor(() =>
    expect(events.map(({ type }) => type)).toEqual([
      "projectChanged",
      "stateChanged",
      "coverageChanged",
    ]),
  );
  expect((await ready(path)).overrides).toEqual({ login: "failed" });
});

it("shows each session and forgets them when the server starts", async () => {
  const controlPort = await freePort();
  const { client, path, events, ready } = await openShop(controlPort);
  await client.call("server.start", { path });
  const { server } = await ready(path);
  const api = new ControlClient(`http://127.0.0.1:${controlPort}`);
  events.length = 0;
  await api.withSession("a").setOverride("login", "ok");
  await fetch(`${server?.url}/cart`, {
    method: "POST",
    body: '{"id":"b"}',
    headers: { "X-Mockvia-Session": "a" },
  });
  const state = (session?: string) =>
    client.call("state.read", { path, name: "cart", session });
  expect(await client.call("sessions.read", { path })).toMatchObject([
    { name: "a", overrides: { login: "ok" }, state: { cart: 2 } },
  ]);
  expect(await state("a")).toHaveLength(2);
  expect(await state()).toHaveLength(1);
  const types = events.map(({ type }) => type).filter((type) => type !== "log");
  expect(types).toEqual(["sessionsChanged", "sessionsChanged"]);

  await client.call("sessions.end", { path, name: "a" });
  expect(await client.call("sessions.read", { path })).toEqual([]);
  await api.withSession("b").reset();
  await client.call("server.stop", { path });
  await client.call("server.start", { path });
  expect(await client.call("sessions.read", { path })).toEqual([]);
});

it("keeps the mock server running when the control port is taken", async () => {
  const { port, close } = await portTaker();
  try {
    const { client, path, ready } = await openShop(port);
    await client.call("server.start", { path });
    const { control, server } = await ready(path);
    expect(control).toEqual({
      problem: expect.stringContaining("controlPort"),
    });
    const answer = await fetch(`${server?.url}/login`, { method: "POST" });
    expect(answer.status).toBe(401);
  } finally {
    await close();
  }
});

it("counts the wires that requests used, and counts again", async () => {
  const { client, path, ready, events } = await openShop(await freePort());
  await client.call("server.start", { path });
  const url = `${(await ready(path)).server?.url}/login`;
  await fetch(url, { method: "POST", body: '{"user":"ann"}' });
  const counts = async () => {
    const { mocks } = await client.call("coverage.read", { path });
    const login = mocks.find(({ mock }) => mock === "login");
    return login?.wires.map(({ count }) => count);
  };
  expect(await counts()).toEqual([1, 0]);
  await client.call("coverage.start", { path });
  expect(await counts()).toEqual([0, 0]);
  expect(events.some(({ type }) => type === "coverageChanged")).toBe(true);
});

it("reads the files again when the control API asks", async () => {
  const controlPort = await freePort();
  const { client, path, ready } = await openShop(controlPort);
  await client.call("server.start", { path });
  const api = new ControlClient(`http://127.0.0.1:${controlPort}`);
  expect(await api.reload()).toEqual({ mocks: 2, commit: null, warnings: [] });
  await writeFile(join(path, "routes/add.yaml"), "id: 1\n");
  await expect(api.reload()).rejects.toMatchObject({ code: "PROJECT_PROBLEM" });
  const { mocks, problems } = await ready(path);
  expect(mocks).toHaveLength(2);
  expect(problems).not.toEqual([]);
});
