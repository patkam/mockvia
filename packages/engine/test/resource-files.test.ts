import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  type ProjectServer,
  type ProjectServerOptions,
  type ReloadEvent,
  startProject,
} from "../src/index.js";

let folder: string;
let server: ProjectServer | undefined;
let events: ReloadEvent[];

const seed = { posts: [{ id: 1, title: "One" }], profile: { name: "a" } };
const write = (name: string, value: unknown) =>
  writeFile(
    join(folder, name),
    typeof value === "string" ? value : JSON.stringify(value),
  );
const saved = async () =>
  JSON.parse(await readFile(join(folder, "resources/db.json"), "utf8"));
const posts = async () => (await fetch(`${server?.url}/posts`)).json();
const add = (title: string) =>
  fetch(`${server?.url}/posts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  });
const within = (check: () => unknown) =>
  vi.waitFor(check, { timeout: 3000, interval: 20 });

async function start(
  place: Parameters<typeof startProject>[0] = folder,
  options: ProjectServerOptions = {},
) {
  server = await startProject(place, {
    settings: { port: 0 },
    ...options,
    onReload: (event) => events.push(event),
  });
  return server;
}

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "mockvia-")));
  events = [];
  await mkdir(join(folder, "resources"));
  await write("mockvia.yaml", "name: x\n");
  await write("resources/db.json", seed);
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  await rm(folder, { recursive: true, force: true });
});

test("starts from the seed every time and leaves the file alone", async () => {
  await start();
  await add("Two");
  expect(await posts()).toHaveLength(2);
  await server?.close();
  await start();
  expect(await posts()).toEqual(seed.posts);
  expect(await saved()).toEqual(seed);
});

test("uses a changed seed file at once", async () => {
  await start();
  await write("resources/db.json", { ...seed, posts: [] });
  await within(async () => expect(await posts()).toEqual([]));
  await write("resources/db.json", '{ "posts": 1 }');
  await within(() => expect(events.at(-1)?.type).toBe("failed"));
  expect(await posts()).toEqual([]);
});

test("writes changes back when asked, and keeps going from them", async () => {
  await write(
    "mockvia.yaml",
    "name: x\nresources: { db: { persist: true } }\n",
  );
  const { engine } = await start();
  await add("Two");
  await within(async () => expect((await saved()).posts).toHaveLength(2));
  await within(() => expect(events.at(-1)?.type).toBe("reloaded"));
  await add("Three");
  engine.shared.resetState();
  engine.shared.resetState("db.posts");
  await server?.close();
  expect((await saved()).posts).toHaveLength(3);
  await start();
  expect(await posts()).toHaveLength(3);
});

test("keeps a change when files are read again while it is written", async () => {
  await write(
    "mockvia.yaml",
    "name: x\nresources: { db: { persist: true } }\n",
  );
  const { reload } = await start();
  for (const count of [2, 3, 4, 5]) {
    await add(`Post ${count}`);
    let isSaved = false;
    while (!isSaved) {
      await Promise.all([reload(), reload(), reload()]);
      isSaved = (await saved()).posts.length === count;
      expect(await posts()).toHaveLength(count);
    }
  }
});

test("does not write back what a session changed", async () => {
  await write(
    "mockvia.yaml",
    "name: x\nresources: { db: { persist: true } }\n",
  );
  const { engine } = await start();
  const session = engine.use("a");
  session.writeState("db.posts", []);
  session.resetState("db");
  expect(session.readState("db.posts")).toEqual(seed.posts);
  session.writeState("db.posts", []);
  await server?.close();
  expect(await saved()).toEqual(seed);
});

test("does not write back when nothing watches the files", async () => {
  await write(
    "mockvia.yaml",
    "name: x\nresources: { db: { persist: true } }\n",
  );
  await start(folder, { isWatched: false });
  await add("Two");
  await server?.close();
  expect(await saved()).toEqual(seed);
});

test("tells when the data cannot be written back", async () => {
  await write(
    "mockvia.yaml",
    "name: x\nresources: { db: { persist: true } }\n",
  );
  await start();
  await rm(join(folder, "resources"), { recursive: true });
  await write("resources", "");
  await add("Two");
  await server?.close();
  expect(events).toContainEqual({
    type: "failed",
    errors: [
      expect.objectContaining({
        message: expect.stringContaining('resource "db" กลับลงไฟล์ไม่ได้'),
      }),
    ],
  });
});

test("forgets changes to a resource that is gone or no longer kept", async () => {
  await write(
    "mockvia.yaml",
    "name: x\nresources: { db: { persist: true } }\n",
  );
  const { engine } = await start();
  engine.shared.writeState("db.posts", []);
  engine.load({
    ...engine.loaded,
    resources: engine.loaded.resources.map((one) => ({
      ...one,
      persist: false,
    })),
  });
  await server?.close();
  expect(await saved()).toEqual(seed);
  await start();
  server?.engine.shared.writeState("db.posts", []);
  server?.engine.load({ ...server.engine.loaded, resources: [], mocks: [] });
  await server?.close();
  expect(await saved()).toEqual(seed);
});

test("serves one data file without a project, and watches it", async () => {
  const file = join(folder, "resources/db.json");
  const { engine, reload } = await start({ resource: file });
  expect(engine.project.name).toBe("db.json");
  expect(await posts()).toEqual(seed.posts);
  await add("Two");
  await write("resources/other.json", {});
  await write("resources/db.json", { posts: [{ id: 7 }] });
  await within(async () => expect(await posts()).toEqual([{ id: 7 }]));
  await rm(file);
  await expect(reload()).rejects.toThrow("เปิดไฟล์นี้ไม่ได้");
});
