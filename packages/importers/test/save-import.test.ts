import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MockFile } from "@mockvia/schema";
import { loadProject } from "@mockvia/schema/project-folder";
import { afterEach, beforeEach, expect, test } from "vitest";
import { saveImported } from "../src/index.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-"));
  await mkdir(join(folder, "routes"));
  await writeFile(
    join(folder, "mockvia.yaml"),
    "name: a\npresets:\n  down: { users: error }\n  slow: { users: ok }\n",
  );
  await writeFile(
    join(folder, "routes/users.yaml"),
    "id: users\nmethod: GET\nurl: /users/:id\nresponses: { ok: {}, error: {} }\n",
  );
});

afterEach(() => rm(folder, { recursive: true, force: true }));

const mock = (id: string, url: string): MockFile => ({
  id,
  method: "GET",
  url,
  default: "ok",
  responses: { ok: { body: id } },
});

test("a new endpoint gets a free id, and nothing else changes", async () => {
  const saved = await saveImported(await loadProject(folder), [
    mock("users", "/people"),
    mock("users", "/persons"),
  ]);
  expect(saved.replaced).toEqual([]);
  expect(saved.changedPresets).toEqual([]);
  expect(new Set([...saved.added, "users"]).size).toBe(3);
  const { mocks } = await loadProject(folder);
  expect(mocks.map(({ id }) => id).sort()).toEqual(
    [...saved.added, "users"].sort(),
  );
});

test("an endpoint that has a mock keeps its id and loses missing responses", async () => {
  const saved = await saveImported(await loadProject(folder), [
    mock("get-user", "/users/:userId"),
  ]);
  expect(saved).toEqual({
    added: [],
    replaced: ["users"],
    changedPresets: ["down"],
  });
  expect(await readdir(join(folder, "routes"))).toEqual(["users.yaml"]);
  const { project, mocks } = await loadProject(folder);
  expect(mocks[0]?.responses).toEqual({ ok: { body: "get-user" } });
  expect(project.presets).toEqual({ down: {}, slow: { users: "ok" } });
});
