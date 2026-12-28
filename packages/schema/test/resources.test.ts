import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  isDbFile,
  MockviaError,
  parseMock,
  readResourceData,
  sampleResourceData,
  writtenMocks,
} from "../src/index.js";
import {
  deleteResource,
  loadProject,
  loadResourceFile,
  putResource,
  readResourceText,
  saveMock,
} from "../src/project-folder.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-"));
  await mkdir(join(folder, "resources"));
  await mkdir(join(folder, "routes"));
  await write("mockvia.yaml", "name: x\n");
});

afterEach(() => rm(folder, { recursive: true, force: true }));

const write = (name: string, value: unknown) =>
  writeFile(
    join(folder, name),
    typeof value === "string" ? value : JSON.stringify(value),
  );
const read = (name: string) => readFile(join(folder, name), "utf8");

async function errorsOf(action: Promise<unknown>) {
  const error = await action.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof MockviaError)) throw error ?? new Error("no error");
  return error.diagnostics.map(({ file, line, message }) => ({
    file: file.slice(folder.length + 1).replaceAll("\\", "/"),
    line,
    message,
  }));
}

const problemsOf = (value: unknown) =>
  readResourceData(value).problems.map(({ path, message }) => [
    path.join("."),
    message,
  ]);

test("reads collections and single resources, and gives missing ids", () => {
  const { data, problems } = readResourceData({
    $schema: "./schema.json",
    posts: [{ title: "a" }, { id: 4 }, { id: null }],
    profile: {},
  });
  expect(problems).toEqual([]);
  expect(data).toEqual({
    posts: [{ title: "a", id: 5 }, { id: 4 }, { id: 6 }],
    profile: {},
  });
});

test("says what is wrong with the data", () => {
  expect(problemsOf([])[0]?.[1]).toContain("ต้องเป็น object");
  expect(problemsOf({ posts: 1 })).toEqual([
    ["posts", '"posts" ต้องเป็นรายการ (collection) หรือ object (ข้อมูลเดี่ยว)'],
  ]);
  expect(problemsOf({ posts: [{ id: 1 }, { id: "1" }] })[0]?.[0]).toBe(
    "posts.1.id",
  );
  expect(problemsOf({ posts: [1] })[0]?.[0]).toBe("posts.0");
  for (const name of ["a/b", ":id", "a*", "", "a?b"]) {
    expect(problemsOf({ [name]: [] })).toHaveLength(1);
  }
});

test("tells a db.json from other JSON", () => {
  expect(isDbFile(sampleResourceData)).toBe(true);
  expect(isDbFile({ $schema: "x", posts: [] })).toBe(true);
  for (const other of [[], null, "x", {}, { a: 1 }, { a: null }]) {
    expect(isDbFile(other)).toBe(false);
  }
});

test("makes routes for the resources of a project", async () => {
  await write("mockvia.yaml", "name: x\nresources: { db: { prefix: /api } }\n");
  await write("resources/db.json", sampleResourceData);
  const { mocks, resources, generated } = await loadProject(folder);
  expect(resources).toMatchObject([{ name: "db", prefix: "/api" }]);
  expect(generated).toHaveLength(mocks.length);
  expect(mocks.map(({ id }) => id)).toContain("get-api-posts-id-comments");
  expect(mocks[0]).toMatchObject({
    schemaVersion: 2,
    id: "get-api-posts",
    default: "resource",
    responses: { resource: { resource: "db" } },
  });
});

test("a written mock takes the place of a generated route", async () => {
  await write("resources/db.json", { posts: [] });
  const before = await loadProject(folder);
  const [first] = before.mocks;
  if (!first) throw new Error("no route");
  await saveMock(folder, first);
  await write(
    "routes/one.yaml",
    "id: one\nmethod: GET\nurl: /posts/:postId\ndefault: ok\nresponses: { ok: {} }\n",
  );
  const loaded = await loadProject(folder);
  expect(loaded.mocks).toHaveLength(before.mocks.length);
  expect(writtenMocks(loaded).map(({ id }) => id)).toEqual([
    "get-posts",
    "one",
  ]);
  expect(await read("routes/get-posts.yaml")).toContain("schemaVersion: 2");
});

test("points at the line that is wrong", async () => {
  await write("resources/db.json", '{\n  "posts": 1\n}');
  expect(await errorsOf(loadProject(folder))).toMatchObject([
    { file: "resources/db.json", line: 2 },
  ]);
  await write("resources/db.json", "{");
  expect((await errorsOf(loadProject(folder)))[0]?.message).toMatch(/^JSON/);
});

test("refuses names that lead nowhere, and shared URLs", async () => {
  await write("mockvia.yaml", "name: x\nresources: { gone: {} }\n");
  await write("resources/db.json", { posts: [] });
  await write(
    "routes/a.yaml",
    "id: a\nmethod: GET\nurl: /a\ndefault: ok\nresponses: { ok: { resource: dbs } }\n",
  );
  expect(await errorsOf(loadProject(folder))).toEqual([
    {
      file: "resources/gone.json",
      line: undefined,
      message:
        'ไม่พบไฟล์ข้อมูลของ resource "gone" ให้สร้างไฟล์นี้ หรือลบ "gone" ออกจาก resources ของ mockvia.yaml',
    },
    {
      file: "routes/a.yaml",
      line: 5,
      message:
        'ไม่มี resource "dbs" หมายถึง "db" ใช่ไหม ให้สร้างไฟล์ resources/dbs.json หรือแก้ชื่อ',
    },
  ]);
  await write("mockvia.yaml", "name: x\n");
  await rm(join(folder, "routes/a.yaml"));
  await write("resources/other.json", { posts: [] });
  expect((await errorsOf(loadProject(folder)))[0]?.message).toContain(
    'resource "db" และ "other" มี /posts เหมือนกัน',
  );
});

test("a response from a resource has no status, body or state", () => {
  const parse = (response: string) =>
    parseMock(
      "a.yaml",
      `id: a\nmethod: GET\nurl: /a\nstate: s\ndefault: ok\nresponses: { ok: { resource: db, ${response} } }\n`,
    );
  expect(() => parse("delayMs: 5, headers: { a: b }")).not.toThrow();
  for (const more of ["status: 200", "body: x", "state: { clear: true }"]) {
    expect(() => parse(more)).toThrow(MockviaError);
  }
});

test("saves, changes and deletes a resource with its settings", async () => {
  const seed = { posts: [{ id: 1 }] };
  await putResource(await loadProject(folder), {
    name: "db",
    seed,
    prefix: "",
    newId: "number",
  });
  expect(await read("mockvia.yaml")).toBe("name: x\n");
  await write(
    "mockvia.yaml",
    "name: x\npresets: { p: { get-posts: resource, post-posts: resource } }\n",
  );
  const changed = await putResource(await loadProject(folder), {
    name: "db",
    seed,
    prefix: "/api",
    newId: "uuid",
    persist: true,
  });
  expect(changed).toEqual(["p"]);
  const loaded = await loadProject(folder);
  expect(loaded.project).toMatchObject({
    presets: { p: {} },
    resources: { db: { prefix: "/api", newId: "uuid", persist: true } },
  });
  await expect(
    putResource(loaded, { name: "two", seed, prefix: "/api" }),
  ).rejects.toThrow("ให้ตั้ง prefix");
  await deleteResource(loaded, "db");
  const left = await loadProject(folder);
  expect(left.mocks).toEqual([]);
  expect(left.project.resources).toBeUndefined();
});

test("opens one data file without a project", async () => {
  const file = join(folder, "my data.json");
  await write("my data.json", { posts: [] });
  expect(await loadResourceFile(file)).toMatchObject({
    folder,
    project: { name: "my data.json" },
    resources: [{ name: "my-data", file }],
  });
  await write("ไทย.json", { posts: [] });
  const thai = await loadResourceFile(join(folder, "ไทย.json"));
  expect(thai.resources[0]?.name).toMatch(/^[a-z0-9-]+$/);
  await expect(loadResourceFile(join(folder, "none.json"))).rejects.toThrow(
    "เปิดไฟล์นี้ไม่ได้: ENOENT",
  );
  expect(readResourceText("a.json", '{ "a": {} }')).toEqual({ a: {} });
});
