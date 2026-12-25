import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { folder, openHost, shopFiles } from "./open-host.js";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const undo of cleanups.splice(0)) undo();
});

async function startApi() {
  const seen: (string | undefined)[] = [];
  const api = createServer((request, response) => {
    seen.push(request.headers.authorization);
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ url: request.url, token: "abc" }));
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  cleanups.push(() => {
    api.closeAllConnections();
    api.close();
  });
  const { port } = api.address() as AddressInfo;
  return { target: `http://127.0.0.1:${port}`, seen };
}

async function openRecording() {
  const host = await openHost();
  const path = await folder({
    ...shopFiles,
    "mockvia.yaml": `${shopFiles["mockvia.yaml"]}port: ${20_000 + Math.floor(Math.random() * 30_000)}\n`,
  });
  const { target, seen } = await startApi();
  const { client, ready } = host;
  await client.call("proxy.save", { path, changes: { target } });
  await client.call("server.start", { path });
  await client.call("record.start", { path });
  const { server } = await ready(path);
  const read = (choices = {}) =>
    client.call("record.read", {
      path,
      merge: [],
      keepSecrets: [],
      ...choices,
    });
  const visit = async (...urls: string[]) => {
    const before = (await read()).mocks.length;
    for (const url of urls) await (await fetch(`${server?.url}${url}`)).text();
    await vi.waitFor(async () =>
      expect((await read()).mocks.length).toBe(before + urls.length),
    );
  };
  const file = (name: string) => readFile(join(path, name), "utf8");
  return { ...host, path, target, seen, read, visit, file };
}

it("needs a target before anything else", async () => {
  const { client } = await openHost();
  const path = await folder(shopFiles);
  const refused = {
    reason: "refused",
    message: expect.stringContaining("URL"),
  };
  for (const call of [
    client.call("record.start", { path }),
    client.call("proxy.save", { path, changes: { record: ["/a"] } }),
    client.call("proxy.saveHeader", { path, name: "A", value: "b" }),
    client.call("proxy.removeHeader", { path, name: "A" }),
  ]) {
    await expect(call).rejects.toMatchObject(refused);
  }
  expect(
    await client.call("record.read", { path, merge: [], keepSecrets: [] }),
  ).toEqual({ mocks: [], suggestions: [], skipped: [], missingVariables: [] });
});

it("records real answers and saves the chosen ones as mocks", async () => {
  const { client, events, path, ready, read, visit, file } =
    await openRecording();
  expect((await ready(path)).recording).toBe(true);
  await visit("/users", "/orders/1", "/orders/2");
  expect(events).toContainEqual({ type: "recordChanged", path });
  const { mocks, suggestions } = await read();
  expect(mocks.map(({ mock }) => mock.id)).toEqual([
    "get-users",
    "get-orders-1",
    "get-orders-2",
  ]);
  await client.call("record.stop", { path });
  expect((await ready(path)).recording).toBe(false);

  const merge = suggestions.map(({ key }) => key);
  const [users, orders] = (await read({ merge })).mocks;
  const save = (key = "", keepSecrets: string[] = []) =>
    client.call("record.save", { path, merge, keepSecrets, keys: [key] });
  expect(await save(orders?.key)).toEqual({ saved: ["get-orders-id"] });
  const saved = await file("routes/get-orders-id.yaml");
  expect(saved).toContain("url: /orders/:id");
  expect(saved).toContain('token: "***"');
  expect((await ready(path)).mocks).toHaveLength(3);
  expect(await save(users?.key, [users?.key ?? ""])).toEqual({
    saved: ["get-users"],
  });
  expect(await file("routes/get-users.yaml")).toContain("token: abc");
  expect((await read()).mocks).toEqual([]);
});

it("drops what is not wanted", async () => {
  const { client, path, read, visit } = await openRecording();
  await visit("/a", "/b");
  const [first] = (await read()).mocks;
  await client.call("record.drop", {
    path,
    merge: [],
    keys: [first?.key ?? ""],
  });
  expect((await read()).mocks.map(({ mock }) => mock.url)).toEqual(["/b"]);
});

it("keeps header values in .env and out of the project file", async () => {
  const { client, path, seen, target, read, visit, file } =
    await openRecording();
  const header = { path, name: "Authorization" };
  await client.call("proxy.saveHeader", { ...header, value: "Bearer abc" });
  await client.call("proxy.save", { path, changes: { record: ["/a", "/b"] } });
  await visit("/a");
  expect(seen).toEqual(["Bearer abc"]);
  const config = await file("mockvia.yaml");
  expect(config).toContain(`\${MOCKVIA_AUTHORIZATION}`);
  expect(config).not.toContain("abc");
  expect(await file(".env")).toContain("Bearer abc");
  expect(await file(".gitignore")).toContain(".env");
  await writeFile(join(path, ".env"), "");
  expect((await read()).missingVariables).toEqual(["MOCKVIA_AUTHORIZATION"]);
  await expect(
    client.call("proxy.saveHeader", { ...header, value: "'\"`" }),
  ).rejects.toMatchObject({ reason: "refused" });
  await client.call("proxy.removeHeader", { path, name: "authorization" });
  await client.call("proxy.save", { path, changes: { record: [] } });
  expect(await file("mockvia.yaml")).toMatch(
    new RegExp(`proxy:\\n {2}target: ${target}\\n$`),
  );
  await client.call("proxy.remove", { path });
  expect(await file("mockvia.yaml")).not.toContain("proxy");
});
