import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MockFile } from "@mockvia/schema";
import { expect, it, vi } from "vitest";
import { folder, openHost } from "./open-host.js";

const seed = {
  posts: [{ id: 1, title: "One" }],
  comments: [{ id: 1, postId: 1 }],
  profile: { name: "a" },
};

async function openBlog(files: Record<string, string> = {}) {
  const host = await openHost();
  const { client, ready } = host;
  const path = await folder({ "mockvia.yaml": "name: blog\n", ...files });
  const text = (file: string) => readFile(join(path, file), "utf8");
  const mock = async (id: string) =>
    (await ready(path)).mocks.find((one) => one.id === id) as MockFile;
  const posts = () => client.call("state.read", { path, name: "db.posts" });
  const add = async (title: string) =>
    client.call("state.write", {
      path,
      name: "db.posts",
      items: [...(await posts()), { id: title, title }] as never,
    });
  const update = (changes: object) =>
    client.call("resource.update", { path, name: "db", changes });
  return { ...host, path, text, mock, posts, add, update };
}

const withSeed = { "resources/db.json": JSON.stringify(seed) };

it("creates a resource from the sample or a file", async () => {
  const { client, ready, path, text } = await openBlog({
    "other/db.json": JSON.stringify(seed),
    "other/wrong.json": '{ "posts": 1 }',
  });
  await client.call("resource.create", {
    path,
    name: "sample",
    prefix: null,
    from: null,
  });
  await client.call("resource.create", {
    path,
    name: "db",
    prefix: "/api",
    from: join(path, "other/db.json"),
  });
  const project = await ready(path);
  expect(project.resources).toEqual([
    {
      name: "db",
      prefix: "/api",
      collections: [
        { name: "posts", store: "db.posts", isSingle: false },
        { name: "comments", store: "db.comments", isSingle: false },
        { name: "profile", store: "db.profile", isSingle: true },
      ],
    },
    expect.objectContaining({ name: "sample" }),
  ]);
  expect(project.generated).toMatchObject({
    "get-api-posts": "db",
    "get-posts": "sample",
  });
  expect(JSON.parse(await text("resources/db.json"))).toEqual(seed);
  expect(await client.call("state.counts", { path })).toMatchObject({
    "db.posts": 1,
    "sample.posts": 3,
  });
  const create = (name: string, from: string | null) =>
    client.call("resource.create", { path, name, prefix: "/x", from });
  await expect(create("db", null)).rejects.toMatchObject({ reason: "refused" });
  await expect(create("a", "other/wrong.json")).rejects.toMatchObject({
    reason: "problems",
    problems: [expect.objectContaining({ file: "wrong.json", line: 1 })],
  });
  await expect(create("a", "none.json")).rejects.toMatchObject({
    reason: "problems",
  });
});

it("puts a matcher on a generated route, and takes it off again", async () => {
  const { client, ready, path, mock } = await openBlog(withSeed);
  const route = await mock("post-posts");
  const next: MockFile = {
    ...route,
    matchers: [
      { id: "empty", body: { fields: { title: "" } }, response: "bad" },
    ],
    responses: { ...route.responses, bad: { status: 400 } },
  };
  const send = (title: string) =>
    client.call("mock.test", {
      path,
      mock: next,
      previousId: route.id,
      request: {
        method: "POST",
        url: "/posts",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      },
    });
  expect(await send("")).toMatchObject({ status: 400 });
  expect(await send("ok")).toMatchObject({ status: 201 });
  expect(await client.call("state.counts", { path })).toMatchObject({
    "db.posts": 1,
  });
  await client.call("mock.save", { path, mock: next, base: route });
  expect((await ready(path)).generated["post-posts"]).toBeUndefined();
  await client.call("preset.save", {
    path,
    name: "p",
    previousName: null,
    overrides: { "post-posts": "bad", "get-posts": "resource" },
  });
  expect(await client.call("mock.delete", { path, id: "post-posts" })).toEqual({
    changedPresets: ["p"],
  });
  const project = await ready(path);
  expect(project.generated["post-posts"]).toBe("db");
  expect(project.project.presets).toEqual({ p: { "get-posts": "resource" } });
  await expect(
    client.call("mock.delete", { path, id: "post-posts" }),
  ).rejects.toMatchObject({ reason: "refused" });
});

it("drops a generated route from presets when a new mock covers it", async () => {
  const { client, path, mock, ready } = await openBlog({
    ...withSeed,
    "mockvia.yaml": "name: blog\npresets: { p: { get-posts: resource } }\n",
  });
  const route = await mock("get-posts");
  const own = { ...route, id: "own", responses: { ok: {} }, default: "ok" };
  expect(
    await client.call("mock.save", { path, mock: own, base: null }),
  ).toEqual({ changedPresets: ["p"] });
  expect((await ready(path)).project.presets).toEqual({ p: {} });
  await expect(
    client.call("mock.save", {
      path,
      mock: { ...own, responses: { ok: { resource: "dbs" } } },
      base: await mock("own"),
    }),
  ).rejects.toMatchObject({ reason: "problems" });
});

it("changes settings, keeps the data, and tells which presets changed", async () => {
  const { path, posts, add, update, ready } = await openBlog({
    ...withSeed,
    "mockvia.yaml": "name: blog\npresets: { p: { get-posts: resource } }\n",
  });
  await add("two");
  expect(await update({ prefix: "/api" })).toEqual({ changedPresets: ["p"] });
  expect(await posts()).toHaveLength(2);
  expect((await ready(path)).project.resources).toEqual({
    db: { prefix: "/api" },
  });
  await update({ prefix: null });
  expect((await ready(path)).project.resources).toBeUndefined();
});

it("resets to the seed, or takes the current data as the seed", async () => {
  const { client, path, posts, add, text } = await openBlog(withSeed);
  await add("two");
  await client.call("state.reset", { path, name: "db" });
  expect(await posts()).toEqual(seed.posts);
  await add("two");
  await client.call("resource.saveSeed", { path, name: "db" });
  await client.call("state.reset", { path, name: "db" });
  expect(await posts()).toHaveLength(2);
  expect(JSON.parse(await text("resources/db.json")).posts).toHaveLength(2);
});

it("writes changes back while the option is on", async () => {
  const { client, path, posts, add, update, text } = await openBlog(withSeed);
  await update({ persist: true });
  await add("two");
  await vi.waitFor(async () =>
    expect(JSON.parse(await text("resources/db.json")).posts).toHaveLength(2),
  );
  await client.call("server.stop", { path });
  await client.call("state.reset", { path });
  expect(await posts()).toHaveLength(2);
  await add("three");
  await client.call("project.close", { path });
  expect(JSON.parse(await text("resources/db.json")).posts).toHaveLength(3);
});

it("keeps a change when the project is edited while it is written", async () => {
  const { client, path, posts, add, update, text } = await openBlog(withSeed);
  await update({ persist: true });
  for (const count of [2, 3, 4, 5]) {
    await add(`post ${count}`);
    let isSaved = false;
    while (!isSaved) {
      await client.call("project.update", {
        path,
        changes: { name: `blog ${count}` },
      });
      const { posts: written } = JSON.parse(await text("resources/db.json"));
      isSaved = written.length === count;
      expect(await posts()).toHaveLength(count);
    }
  }
});

it("deletes a resource only when no mock uses it", async () => {
  const { client, path, mock, ready } = await openBlog(withSeed);
  const route = await mock("get-posts");
  const own = { ...route, order: 5 };
  await client.call("mock.save", { path, mock: own, base: route });
  const remove = (name = "db") =>
    client.call("resource.delete", { path, name });
  await expect(remove()).rejects.toMatchObject({
    message: expect.stringContaining("get-posts"),
  });
  await client.call("mock.delete", { path, id: "get-posts" });
  expect(await remove()).toEqual({ changedPresets: [] });
  expect((await ready(path)).mocks).toEqual([]);
  await expect(
    client.call("resource.update", { path, name: "db", changes: {} }),
  ).rejects.toMatchObject({ reason: "refused" });
});

it("shows a problem when the data cannot be written back", async () => {
  const { path, add, update, ready } = await openBlog(withSeed);
  await update({ persist: true });
  await rm(join(path, "resources"), { recursive: true });
  await writeFile(join(path, "resources"), "");
  await add("two");
  await vi.waitFor(async () =>
    expect((await ready(path)).problems).not.toEqual([]),
  );
});
