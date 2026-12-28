import { expect, test } from "vitest";
import type { MockEngine, MockRequest } from "../src/index.js";
import { engineOf, get, post, resource } from "./project.js";

const db = () => ({
  posts: [
    { id: 1, title: "One" },
    { id: 2, title: "Two" },
  ],
  comments: [
    { id: 1, body: "hi", postId: 1 },
    { id: 2, body: "there", postId: 2 },
  ],
  likes: [{ id: 1, commentId: 1 }],
  profile: { name: "typicode" },
});

const open = (
  mocks: string[] = [],
  settings: Parameters<typeof resource>[1] = {},
  data: unknown = db(),
) => engineOf(mocks, {}, [], [resource(data, settings)]);

const send = (method: string, url: string, body?: unknown): MockRequest =>
  body === undefined ? { method, url } : { ...post(url, body), method };

function answer(engine: MockEngine, request: MockRequest) {
  const { status, body, warnings, headers } = engine.handle(request);
  return {
    status,
    body: JSON.parse(body ?? "null"),
    warnings,
    headers: Object.fromEntries(headers),
  };
}

test("creates every route of a collection and a single resource", () => {
  const urls = open([], { prefix: "/api" }).mocks.map(
    ({ method, url }) => `${method} ${url}`,
  );
  expect(urls).toEqual(
    expect.arrayContaining([
      "GET /api/posts",
      "POST /api/posts",
      "GET /api/posts/:id",
      "PUT /api/posts/:id",
      "PATCH /api/posts/:id",
      "DELETE /api/posts/:id",
      "GET /api/posts/:id/comments",
      "GET /api/profile",
      "PUT /api/profile",
      "PATCH /api/profile",
    ]),
  );
  expect(urls).not.toContain("POST /api/profile");
});

test("answers under the prefix", () => {
  const engine = open([], { prefix: "/api/v1" });
  expect(answer(engine, get("/api/v1/posts/2")).body).toEqual({
    id: 2,
    title: "Two",
  });
  expect(answer(engine, get("/api/v1/posts/2/comments")).body).toHaveLength(1);
});

test("says why an item or a route is missing", () => {
  const engine = open();
  const missing = answer(engine, get("/posts/9"));
  expect(missing).toMatchObject({ status: 404, body: {} });
  expect(missing.warnings).toEqual(['ไม่มีรายการ "9" ใน "db.posts"']);
});

test("refuses a repeated id, and a body that is not an object", () => {
  const engine = open();
  const repeated = answer(engine, post("/posts", { id: 1 }));
  expect(repeated.status).toBe(409);
  expect(repeated.body.error.message).toBe(
    'มีรายการที่ "id" เป็น 1 แล้วใน "db.posts"',
  );
  expect(answer(engine, post("/posts", [1])).status).toBe(400);
  expect(answer(engine, send("PUT", "/posts/1", "text")).status).toBe(400);
  expect(answer(engine, post("/posts", { id: { a: 1 } })).status).toBe(400);
  expect(engine.shared.readState("db.posts")).toEqual(db().posts);
});

test("answers 413 when the body is too large to read", () => {
  const engine = engineOf([], { matchBodyBytes: 10 }, [], [resource(db())]);
  const { status, body } = answer(
    engine,
    post("/posts", { title: "long enough" }),
  );
  expect(status).toBe(413);
  expect(body.error.code).toBe("BODY_TOO_LARGE");
});

test("answers 400 to a pattern that cannot be used", () => {
  const { status, body } = answer(open(), get("/posts?title_like=("));
  expect(status).toBe(400);
  expect(body.error.code).toBe("QUERY_INVALID");
  expect(body.error.message).toMatch(/^query title_like: /);
});

test("starts from the first page for page 0", () => {
  const { headers, body } = answer(open(), get("/posts?_page=0&_limit=1"));
  expect(body).toEqual([{ id: 1, title: "One" }]);
  expect(headers).toMatchObject({
    "X-Total-Count": "2",
    Link: '</posts?_page=1&_limit=1>; rel="first", </posts?_page=2&_limit=1>; rel="next", </posts?_page=2&_limit=1>; rel="last"',
  });
});

test("writes links with the address the caller used", () => {
  const { headers } = answer(open(), {
    ...post("/posts", { title: "x" }),
    headers: { host: "mock.test", "x-forwarded-proto": "https" },
  });
  expect(headers.Location).toBe("https://mock.test/posts/3");
});

test("makes a uuid when asked, or when the ids are text", () => {
  const uuid = /^[0-9a-f-]{36}$/;
  const chosen = open([], { newId: "uuid" });
  expect(answer(chosen, post("/posts", {})).body.id).toMatch(uuid);
  const text = open([], {}, { posts: [{ id: "a" }] });
  expect(answer(text, post("/posts", {})).body.id).toMatch(uuid);
  const mixed = open([], {}, { posts: [{ id: 1 }, { id: "2" }] });
  expect(answer(mixed, post("/posts", { id: null })).body.id).toBe(3);
  const empty = open([], {}, { posts: [] });
  expect(answer(empty, post("/posts", {})).body.id).toBe(1);
});

test("removes what belongs to a removed item", () => {
  const engine = open();
  expect(answer(engine, send("DELETE", "/posts/1"))).toMatchObject({
    status: 200,
    body: {},
  });
  expect(answer(engine, get("/comments")).body).toEqual([db().comments[1]]);
  expect(answer(engine, get("/likes")).body).toEqual([]);
});

test("puts matchers, faults and headers over a generated route", () => {
  const engine = open([
    `id: create
method: POST
url: /posts
matchers:
  - { id: no-title, body: { fields: { title: "" } }, response: bad }
responses:
  bad: { status: 400, body: { error: title } }
  data: { resource: db, delayMs: 20, headers: { Location: /own, X-A: a } }
default: data
`,
  ]);
  expect(
    engine.mocks.filter(
      ({ method, url }) => method === "POST" && url === "/posts",
    ),
  ).toHaveLength(1);
  expect(answer(engine, post("/posts", { title: "" })).status).toBe(400);
  const reply = engine.handle(post("/posts", { title: "ok" }));
  expect(reply).toMatchObject({ status: 201, delayMs: 20 });
  expect(reply.headers).toEqual([
    ["Content-Type", "application/json; charset=utf-8"],
    ["Location", "/own"],
    ["X-A", "a"],
  ]);
  expect(answer(engine, get("/posts")).body).toHaveLength(3);
});

test("answers 404 to requests a hand-written route sends to no data", () => {
  const route = (id: string, method: string, url: string) =>
    `id: ${id}\nmethod: ${method}\nurl: ${url}\ndefault: data\nresponses: { data: { resource: db } }\n`;
  const engine = open(
    [
      route("other", "GET", "/other"),
      route("deep", "GET", "/api/posts/1/comments/1"),
      route("post-one", "POST", "/api/posts/:id"),
      route("delete-all", "DELETE", "/api/posts"),
      route("nested", "POST", "/api/posts/:id/comments"),
      route("no-nested", "GET", "/api/posts/:id/none"),
      route("delete-profile", "DELETE", "/api/profile"),
      route("profile-part", "GET", "/api/profile/name"),
    ],
    { prefix: "/api" },
  );
  const requests = [
    send("GET", "/other"),
    send("GET", "/api/posts/1/comments/1"),
    send("POST", "/api/posts/1", {}),
    send("DELETE", "/api/posts"),
    send("POST", "/api/posts/1/comments", {}),
    send("GET", "/api/posts/1/none"),
    send("DELETE", "/api/profile"),
    send("GET", "/api/profile/name"),
  ];
  for (const request of requests) {
    const { status, warnings } = answer(engine, request);
    expect(status).toBe(404);
    expect(warnings).toHaveLength(1);
  }
});

test("reports changes, and changes nothing in a preview", () => {
  const engine = open();
  const changes = [
    engine.handle(post("/posts", {})),
    engine.handle(send("PATCH", "/posts/1", { a: 1 })),
    engine.handle(send("DELETE", "/posts/2")),
    engine.handle(send("PATCH", "/profile", { a: 1 })),
  ].map(({ stateChange }) => stateChange);
  expect(changes).toEqual([
    { store: "db.posts", action: "add", key: "3" },
    { store: "db.posts", action: "update", key: "1" },
    { store: "db.posts", action: "remove", key: "2" },
    { store: "db.profile", action: "update" },
  ]);
  engine.preview(post("/posts", {}));
  engine.preview(send("PUT", "/profile", {}));
  expect(engine.shared.stateCounts).toMatchObject({ "db.posts": 2 });
  expect(engine.shared.readState("db.profile")).toEqual([
    { name: "typicode", a: 1 },
  ]);
});

test("reads, writes and resets collections as state", () => {
  const engine = open();
  const { shared } = engine;
  expect(shared.stateNames).toEqual([
    "db.posts",
    "db.comments",
    "db.likes",
    "db.profile",
  ]);
  shared.writeState("db.posts", [{ id: 9 }]);
  shared.writeState("db.profile", [{ name: "b" }]);
  expect(answer(engine, get("/profile")).body).toEqual({ name: "b" });
  shared.resetState("db.posts");
  expect(shared.readState("db.posts")).toEqual(db().posts);
  expect(shared.readState("db.profile")).toEqual([{ name: "b" }]);
  shared.resetState("db");
  expect(shared.readState("db.profile")).toEqual([db().profile]);
  shared.writeState("db.posts", []);
  shared.resetState();
  expect(shared.readState("db.posts")).toEqual(db().posts);
  expect(() => shared.writeState("db.profile", [])).toThrow("ข้อมูลเดี่ยว");
  expect(() => shared.writeState("db.profile", {})).toThrow("ข้อมูลเดี่ยว");
});

test("keeps data apart per session", () => {
  const engine = open();
  const inSession = (request: MockRequest) => ({
    ...request,
    headers: { ...request.headers, "x-mockvia-session": "a" },
  });
  engine.handle(inSession(post("/posts", { title: "mine" })));
  expect(answer(engine, inSession(get("/posts"))).body).toHaveLength(3);
  expect(answer(engine, get("/posts")).body).toHaveLength(2);
});

test("keeps the data on a reload until the seed changes", () => {
  const engine = open();
  engine.handle(post("/posts", {}));
  engine.handle(send("PATCH", "/profile", { a: 1 }));
  engine.load(open().loaded);
  expect(engine.shared.stateCounts["db.posts"]).toBe(3);
  expect(engine.shared.readState("db.profile")).toEqual([
    { name: "typicode", a: 1 },
  ]);
  engine.load(open([], {}, { posts: [], profile: { name: "new" } }).loaded);
  expect(engine.shared.stateCounts).toEqual({ "db.posts": 0, "db.profile": 1 });
  expect(engine.shared.readState("db.profile")).toEqual([{ name: "new" }]);
});
