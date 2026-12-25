import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { type MockFile, presetsAfter, withPresets } from "../src/index.js";
import { readProjectFile } from "../src/project-folder.js";

const presets = {
  down: { login: "failed", cart: "down" },
  other: { cart: "ok" },
};
const login = (id: string, ...responses: string[]): MockFile => ({
  id,
  method: "GET",
  url: "/login",
  responses: Object.fromEntries(responses.map((name) => [name, {}])),
});

test("a renamed mock keeps its place in the presets", () => {
  expect(presetsAfter(presets, "login", login("sign-in", "failed"))).toEqual({
    presets: { ...presets, down: { "sign-in": "failed", cart: "down" } },
    changed: [],
  });
});

test("a lost response or mock leaves the presets that used it", () => {
  const without = {
    presets: { ...presets, down: { cart: "down" } },
    changed: ["down"],
  };
  expect(presetsAfter(presets, "login", login("login", "ok"))).toEqual(without);
  expect(presetsAfter(presets, "login", undefined)).toEqual(without);
});

test("a project without presets has no presets key", () => {
  expect(withPresets({ name: "a", presets }, {})).toEqual({ name: "a" });
  expect(withPresets({ name: "a" }, presets)).toEqual({ name: "a", presets });
});

test("the project file is read on its own", async () => {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-"));
  try {
    expect(await readProjectFile(folder)).toBeUndefined();
    await writeFile(join(folder, "mockvia.yaml"), "name: a\ncontrolPort: 9\n");
    expect(await readProjectFile(folder)).toMatchObject({ controlPort: 9 });
  } finally {
    await rm(folder, { recursive: true });
  }
});
