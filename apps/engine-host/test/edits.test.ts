import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { MockFile } from "@mockvia/schema";
import { expect, it } from "vitest";
import { folder, openHost, shopFiles } from "./open-host.js";

async function openShop(files: Record<string, string> = shopFiles) {
  const host = await openHost();
  const path = await folder(files);
  const { client, ready } = host;
  const mock = async (id: string) =>
    (await ready(path)).mocks.find((item) => item.id === id) as MockFile;
  const save = (next: MockFile, base: MockFile | null) =>
    client.call("mock.save", { path, mock: next, base });
  const text = (file: string) => readFile(join(path, file), "utf8");
  return { ...host, path, mock, save, text };
}

it("saves a mock under a new id and keeps its comments and presets", async () => {
  const { ready, path, mock, save, text } = await openShop();
  const login = await mock("login");
  expect(await save({ ...login, id: "sign-in" }, login)).toEqual({
    changedPresets: [],
  });
  expect(await text("routes/sign-in.yaml")).toContain("# ของทีม web");
  await expect(text("routes/login.yaml")).rejects.toThrow("ENOENT");
  expect((await ready(path)).project.presets).toEqual({
    down: { "sign-in": "failed" },
  });
});

it("takes a deleted response or mock out of the presets", async () => {
  const { client, ready, path, mock, save } = await openShop();
  const login = await mock("login");
  const { failed: _failed, ...responses } = login.responses;
  const { default: _default, ...rest } = login;
  expect(await save({ ...rest, responses }, login)).toEqual({
    changedPresets: ["down"],
  });
  expect((await ready(path)).project.presets).toEqual({ down: {} });
  expect(await client.call("mock.delete", { path, id: "login" })).toEqual({
    changedPresets: [],
  });
  expect((await ready(path)).mocks.map(({ id }) => id)).toEqual(["add"]);
});

it("refuses to overwrite another mock or a file that changed", async () => {
  const { mock, save } = await openShop();
  const login = await mock("login");
  await expect(save({ ...login, id: "add" }, login)).rejects.toMatchObject({
    reason: "refused",
  });
  await expect(save(login, null)).rejects.toMatchObject({ reason: "refused" });
  await expect(save(login, { ...login, url: "/old" })).rejects.toMatchObject({
    reason: "fileChanged",
  });
  await expect(
    save({ ...login, state: "basket" }, login),
  ).rejects.toMatchObject({ reason: "problems" });
  await expect(save({ ...login, url: "login" }, login)).rejects.toMatchObject({
    reason: "problems",
    problems: [{ message: expect.stringContaining("/") }],
  });
});

it("tries a mock before it is saved, without changing the state", async () => {
  const { client, path, mock } = await openShop();
  const login = await mock("login");
  const request = {
    method: "POST",
    url: "/login",
    headers: { "content-type": "application/json" },
    body: '{ "user": "bob" }',
  };
  const test = (draft: MockFile, previousId: string | null) =>
    client.call("mock.test", { path, mock: draft, previousId, request });
  expect(await test(login, "login")).toMatchObject({
    status: 401,
    match: { outcome: "default", tried: [{ id: "right", matched: false }] },
  });
  const draft: MockFile = {
    ...login,
    id: "bob",
    order: -1,
    matchers: [
      { id: "bob", body: { fields: { user: "bob" } }, response: "ok" },
    ],
  };
  expect(await test(draft, "login")).toMatchObject({
    body: '{"message":"hi bob"}',
    match: { mock: "bob", matcher: "bob" },
  });
  const add = await mock("add");
  await client.call("mock.test", {
    path,
    mock: add,
    previousId: "add",
    request: { ...request, url: "/cart", body: '{ "id": "z" }' },
  });
  expect(await client.call("state.read", { path, name: "cart" })).toEqual([
    { id: "a" },
  ]);
  await expect(test({ ...login, id: "" }, null)).rejects.toMatchObject({
    reason: "problems",
  });
});

it("tries a sample against a URL", async () => {
  const { client } = await openHost();
  const attempt = (url: MockFile["url"], sample: string) =>
    client.call("url.try", { url, sample });
  expect(await attempt("/a/:id", "http://x.test/a/%E0%B8%81?b=1")).toEqual({
    matched: true,
    params: { id: "ก" },
  });
  expect(await attempt({ regex: "/a/\\d+" }, "/a/x%")).toEqual({
    matched: false,
    params: {},
  });
});

it("changes the settings of a project", async () => {
  const { client, ready, path } = await openShop();
  const setFake = (fake: { seed: number } | null) =>
    client.call("project.update", { path, changes: { fake } });
  await setFake({ seed: 7 });
  await client.call("project.update", { path, changes: { port: 4555 } });
  expect((await ready(path)).project.fake).toEqual({ seed: 7 });
  await setFake(null);
  expect((await ready(path)).project.fake).toBeUndefined();
  expect((await ready(path)).project).toMatchObject({
    name: "shop",
    port: 4555,
  });
});

it("adds, renames and deletes presets", async () => {
  const { client, ready, path } = await openShop();
  const presets = async () => (await ready(path)).project.presets;
  const save = (name: string, previousName: string | null, response: string) =>
    client.call("preset.save", {
      path,
      name,
      previousName,
      overrides: { login: response },
    });
  await save("ระบบปกติ", null, "ok");
  await expect(save("down", "ระบบปกติ", "ok")).rejects.toMatchObject({
    reason: "refused",
  });
  await client.call("preset.apply", { path, name: "down" });
  await save("ระบบล่ม", "down", "ok");
  expect(await presets()).toEqual({
    ระบบล่ม: { login: "ok" },
    ระบบปกติ: { login: "ok" },
  });
  expect((await ready(path)).preset).toEqual({
    name: "ระบบล่ม",
    modified: false,
  });
  await client.call("preset.delete", { path, name: "ระบบล่ม" });
  await client.call("preset.delete", { path, name: "ระบบปกติ" });
  expect(await presets()).toBeUndefined();
});

it("adds, seeds and deletes stores", async () => {
  const { client, ready, path, text } = await openShop({
    ...shopFiles,
    "mockvia.yaml": "name: shop\nstate:\n  orders: { key: code }\n",
  });
  await client.call("store.create", { path, name: "users" });
  await expect(
    client.call("store.create", { path, name: "users" }),
  ).rejects.toMatchObject({ reason: "refused" });
  const seed = [{ code: 1 }];
  await client.call("store.saveSeed", { path, name: "orders", seed });
  expect(JSON.parse(await text("state/orders.json"))).toEqual(seed);
  expect(await client.call("state.read", { path, name: "orders" })).toEqual(
    seed,
  );
  await expect(
    client.call("store.saveSeed", { path, name: "users", seed }),
  ).rejects.toMatchObject({ reason: "problems" });
  await expect(
    client.call("store.delete", { path, name: "cart" }),
  ).rejects.toMatchObject({ message: expect.stringContaining("add") });
  await client.call("store.delete", { path, name: "users" });
  await client.call("store.delete", { path, name: "orders" });
  const project = await ready(path);
  expect(project.stores.map(({ name }) => name)).toEqual(["cart"]);
  expect(project.project.state).toBeUndefined();
});
