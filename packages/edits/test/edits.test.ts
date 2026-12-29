import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MockFile } from "@mockvia/schema";
import { loadProject } from "@mockvia/schema/project-folder";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  editMock,
  editPreset,
  mocksWith,
  removeMock,
  removePreset,
} from "../src/index.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-edits-"));
  for (const part of ["routes", "state", "resources"]) {
    await mkdir(join(folder, part));
  }
  const files = {
    "mockvia.yaml": "name: shop\npresets:\n  down: { login: failed }\n",
    "routes/login.yaml":
      "id: login # ของทีม web\nmethod: POST\nurl: /login\ndefault: failed\nresponses:\n  ok: { status: 200 }\n  failed: { status: 401 }\n",
    "state/cart.json": "[]",
    "resources/db.json": '{ "posts": [{ "id": 1 }] }',
  };
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(folder, name), text);
  }
});

afterEach(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));

const load = () => loadProject(folder);
const presets = async () => (await load()).project.presets;

async function login() {
  const loaded = await load();
  const base = loaded.mocks.find(({ id }) => id === "login") as MockFile;
  return { loaded, base };
}

it("renames a mock with its comments and presets", async () => {
  const { loaded, base } = await login();
  const mock = { ...base, id: "sign-in" };
  expect(await editMock(loaded, { mock, base })).toEqual({
    changedPresets: [],
  });
  const text = await readFile(join(folder, "routes/sign-in.yaml"), "utf8");
  expect(text).toContain("# ของทีม web");
  expect(await presets()).toEqual({ down: { "sign-in": "failed" } });
});

it("refuses a taken id, a changed file and unknown names", async () => {
  const { loaded, base } = await login();
  const attempt = (mock: MockFile, from: MockFile | null) =>
    editMock(loaded, { mock, base: from });
  await expect(attempt(base, null)).rejects.toMatchObject({
    reason: "refused",
  });
  await expect(attempt(base, { ...base, url: "/old" })).rejects.toMatchObject({
    reason: "fileChanged",
  });
  await expect(attempt({ ...base, state: "card" }, base)).rejects.toThrow(
    'ไม่มี store "card"',
  );
  const responses = { ...base.responses, ok: { resource: "bd" } };
  await expect(attempt({ ...base, responses }, base)).rejects.toThrow(
    'ไม่มี resource "bd"',
  );
});

it("deletes a mock and its place in presets, but not one of a resource", async () => {
  const { loaded } = await login();
  const [route] = loaded.generated;
  await expect(
    removeMock(loaded, route?.mock.id as string),
  ).rejects.toMatchObject({ reason: "refused" });
  expect(await removeMock(loaded, "login")).toEqual({
    changedPresets: ["down"],
  });
  expect(await presets()).toEqual({ down: {} });
});

it("puts mocks in the order that they are checked", async () => {
  const { loaded, base } = await login();
  const ids = mocksWith(loaded, undefined, { ...base, id: "a", order: -1 }).map(
    ({ id }) => id,
  );
  expect(ids.indexOf("a")).toBeLessThan(ids.indexOf("login"));
});

it("adds, renames and deletes presets", async () => {
  const overrides = { login: "ok" };
  await editPreset(await load(), {
    name: "fine",
    previousName: null,
    overrides,
  });
  await expect(
    editPreset(await load(), { name: "down", previousName: "fine", overrides }),
  ).rejects.toMatchObject({ reason: "refused" });
  await editPreset(await load(), {
    name: "broken",
    previousName: "down",
    overrides,
  });
  expect(await presets()).toEqual({ broken: overrides, fine: overrides });
  await removePreset(await load(), "broken");
  expect(await presets()).toEqual({ fine: overrides });
});

it("works in a project without presets", async () => {
  await writeFile(join(folder, "mockvia.yaml"), "name: shop\n");
  const { loaded, base } = await login();
  const other = { ...base, id: "other", url: "/other" };
  expect(await editMock(loaded, { mock: other, base: null })).toEqual({
    changedPresets: [],
  });
  await removePreset(await load(), "none");
  expect(await removeMock(await load(), "other")).toEqual({
    changedPresets: [],
  });
  const overrides = { login: "ok" };
  await editPreset(await load(), {
    name: "fine",
    previousName: null,
    overrides,
  });
  expect(await presets()).toEqual({ fine: overrides });
});
