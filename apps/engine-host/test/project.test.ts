import { readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { expect, it, vi } from "vitest";
import { folder, loginYaml, openHost, shopFiles } from "./open-host.js";

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

it("creates a project once", async () => {
  const { client } = await openHost();
  const location = await folder();
  const project = { location, name: "ร้านค้า", port: 4005 };
  const path = join(location, "ร้านค้า");
  expect(await client.call("project.create", project)).toMatchObject({
    path,
    state: "ready",
    project: { name: "ร้านค้า", port: 4005 },
    mocks: [],
    server: null,
  });
  await expect(client.call("project.create", project)).rejects.toMatchObject({
    reason: "refused",
    message: expect.stringContaining(path),
  });
});

it("says why a folder is not a readable project", async () => {
  const { client, events } = await openHost();
  const path = await folder({ "readme.txt": "" });
  const read = (at = path) => client.call("project.read", { path: at });
  expect(await read()).toMatchObject({ state: "noConfig" });
  expect(await read(join(path, "gone"))).toMatchObject({ state: "missing" });
  await writeFile(join(path, "mockvia.yaml"), "name: 1");
  expect(await read()).toMatchObject({
    state: "invalid",
    problems: [{ line: 1 }],
  });
  await expect(client.call("server.start", { path })).rejects.toMatchObject({
    reason: "problems",
  });
  await writeFile(join(path, "mockvia.yaml"), "name: fixed");
  await vi.waitFor(async () => {
    expect(events).toContainEqual({ type: "projectChanged", path });
    expect(await read()).toMatchObject({ state: "ready" });
  });
  await rm(join(path, "mockvia.yaml"));
  expect(await read()).toMatchObject({ state: "noConfig" });
});

it("keeps the last good mocks while a file is broken", async () => {
  const { ready } = await openHost();
  const path = await folder(shopFiles);
  expect((await ready(path)).problems).toEqual([]);
  await writeFile(join(path, "routes/login.yaml"), "id: login\nmethod: X\n");
  await vi.waitFor(async () => {
    const project = await ready(path);
    expect(project.problems.length).toBeGreaterThan(0);
    expect(project.mocks).toHaveLength(2);
  });
});

it("says nothing when a file is written again with the same content", async () => {
  const { events, ready } = await openHost();
  const path = await folder(shopFiles);
  await ready(path);
  await writeFile(join(path, "routes/login.yaml"), loginYaml);
  await sleep(500);
  expect(events).toEqual([]);
  await writeFile(join(path, "mockvia.yaml"), "name: store\n");
  await vi.waitFor(async () => {
    expect((await ready(path)).project.name).toBe("store");
  });
});

it("serves the mocks, with the log, state and overrides", async () => {
  const { client, events, ready } = await openHost();
  const port = await freePort();
  const path = await folder({
    ...shopFiles,
    "mockvia.yaml": `${shopFiles["mockvia.yaml"]}port: ${port}\n`,
  });
  await client.call("server.start", { path });
  await client.call("server.start", { path });
  const { server } = await ready(path);
  expect(server).toEqual({ url: `http://127.0.0.1:${port}`, port });
  const post = (url: string, body: object) =>
    fetch(`${server?.url}${url}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  expect((await post("/login", { user: "ann" })).status).toBe(200);

  await client.call("override.set", {
    path,
    mock: "login",
    response: "failed",
  });
  expect((await post("/login", { user: "ann" })).status).toBe(401);
  expect((await ready(path)).overrides).toEqual({ login: "failed" });
  await client.call("override.set", { path, mock: "login", response: null });
  await client.call("preset.apply", { path, name: "down" });
  expect((await ready(path)).preset).toEqual({ name: "down", modified: false });
  await client.call("override.reset", { path });
  expect((await ready(path)).preset).toBeNull();

  await post("/cart", { id: "b" });
  const cart = { path, name: "cart" };
  expect(await client.call("state.read", cart)).toEqual([
    { id: "a" },
    { id: "b" },
  ]);
  await vi.waitFor(() =>
    expect(events).toContainEqual({ type: "stateChanged", path }),
  );
  await client.call("state.write", { ...cart, items: [{ id: "c" }] });
  expect(await client.call("state.read", cart)).toEqual([{ id: "c" }]);
  await expect(
    client.call("state.write", { ...cart, items: {} }),
  ).rejects.toMatchObject({ reason: "refused" });
  await client.call("state.reset", { path });
  expect(await client.call("state.read", cart)).toEqual([{ id: "a" }]);

  const log = await client.call("log.read", { path });
  expect(log.map(({ outcome }) => outcome)).toEqual([
    "matcher",
    "override",
    "default",
  ]);
  const to = join(path, "log.har");
  await client.call("log.export", { path, to });
  expect(JSON.parse(await readFile(to, "utf8")).log.entries).toHaveLength(3);
  await client.call("log.clear", { path });
  expect(await client.call("log.read", { path })).toEqual([]);
  expect(events.some(({ type }) => type === "log")).toBe(true);

  await client.call("server.stop", { path });
  expect((await ready(path)).server).toBeNull();
  await client.call("project.close", { path });
});

it("explains a port that is in use", async () => {
  const { client } = await openHost();
  const port = await freePort();
  const paths = await Promise.all(
    [1, 2].map(() => folder({ "mockvia.yaml": `name: a\nport: ${port}\n` })),
  );
  await client.call("server.start", { path: paths[0] as string });
  await expect(
    client.call("server.start", { path: paths[1] as string }),
  ).rejects.toMatchObject({
    reason: "refused",
    message: expect.stringContaining(String(port)),
  });
});

it("reports what it did not expect", async () => {
  const { client } = await openHost();
  const path = await folder(shopFiles);
  await expect(
    client.call("log.export", { path, to: join(path, "no/log.har") }),
  ).rejects.toMatchObject({ reason: "internal" });
});
