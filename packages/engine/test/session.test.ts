import { afterEach, expect, test, vi } from "vitest";
import { sessionIn, startServer } from "../src/index.js";
import { withoutOwnHeaders } from "../src/session-name.js";
import { mostSessions, sessionLifeMs } from "../src/sessions.js";
import { engineOf, get, project } from "./project.js";

const login =
  "id: login\nmethod: GET\nurl: /login\ndefault: ok\nresponses: { ok: {}, down: { status: 500 }, slow: { status: 503 } }\n";
const add =
  'id: add\nmethod: GET\nurl: /add/:id\nstate: cart\ndefault: ok\nresponses: { ok: { status: 201, state: { add: { id: "{{params.id}}" } } } }\n';
const presets = { ล่ม: { login: "down" } };
const stores = [{ seed: [{ id: "seed" }] }];
const engine = () => engineOf([login, add], { presets }, stores);

const as = (session: string, url = "/login") => ({
  ...get(url),
  headers: { "X-Mockvia-Session": session },
});

afterEach(() => {
  vi.useRealTimers();
});

test.each([
  [{ "X-Mockvia-Session": " a " }, "a"],
  [{ "x-mockvia-session": "a", cookie: "mockvia_session=b" }, "a"],
  [{ "x-mockvia-session": "", cookie: "x=1; mockvia_session=b%20c" }, "b c"],
  [{ cookie: ["x=1", "mockvia_session=b"] }, "b"],
  [{ cookie: "not_mockvia_session=b; mockvia_session=" }, undefined],
  [{}, undefined],
  [undefined, undefined],
])("the headers %j name session %s", (headers, session) => {
  expect(sessionIn(headers)).toBe(session);
});

test("two sessions and the shared part force different responses", () => {
  const target = engine();
  target.use("a").setOverride("login", "down");
  target.use("b").setOverride("login", "slow");
  const statuses = () =>
    [as("a"), as("b"), as("c"), get("/login")].map(
      (request) => target.handle(request).status,
    );
  expect(statuses()).toEqual([500, 503, 200, 200]);
  target.shared.applyPreset("ล่ม");
  target.use("b").resetOverrides();
  expect(statuses()).toEqual([500, 200, 200, 500]);
  expect(target.match(as("a")).response).toBe("down");
  expect(target.match(get("/login"), "b").response).toBe("ok");
});

test("each session starts from the seed and remembers its own data", () => {
  const target = engine();
  target.handle(get("/add/shared"));
  target.handle(as("a", "/add/one"));
  target.handle(as("a", "/add/two"));
  target.preview(as("a", "/add/three"));
  const ids = (session?: string) =>
    target
      .peek(session)
      .readState("cart")
      .map(({ id }) => id);
  expect(ids()).toEqual(["seed", "shared"]);
  expect(ids("a")).toEqual(["seed", "one", "two"]);
  expect(ids("b")).toEqual(["seed"]);
});

test("coverage is counted for the session and for the whole server", () => {
  const target = engine();
  target.handle(as("a"));
  target.handle(as("b"));
  target.handle(get("/login"));
  const count = (session?: string) =>
    target.peek(session).coverage.mocks[0]?.wires[0]?.count;
  expect([count(), count("a"), count("c")]).toEqual([3, 1, 0]);
  target.use("a").startCoverage();
  expect([count(), count("a"), count("b")]).toEqual([3, 0, 1]);
});

test("looking at a session does not start it", () => {
  const target = engine();
  target.match(as("a"));
  target.preview(as("a"));
  target.peek("a");
  expect(target.sessions.list()).toEqual([]);
});

test("a session is listed until it was unused for 30 minutes", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 0 });
  const target = engine();
  target.use("a").applyPreset("ล่ม");
  target.handle(as("b", "/add/one"));
  vi.setSystemTime(sessionLifeMs - 1);
  target.handle(as("a"));
  const [a, b] = target.sessions.list();
  expect(a).toEqual({
    name: "a",
    startedAt: new Date(0).toISOString(),
    lastUsedAt: new Date(sessionLifeMs - 1).toISOString(),
    overrides: { login: "down" },
    activePreset: { name: "ล่ม", modified: false },
    state: { cart: 1 },
  });
  expect(b).toMatchObject({
    name: "b",
    activePreset: null,
    state: { cart: 2 },
  });
  vi.setSystemTime(sessionLifeMs);
  expect(target.sessions.list().map(({ name }) => name)).toEqual(["a"]);
  expect(target.peek("b").readState("cart")).toHaveLength(1);
  vi.setSystemTime(3 * sessionLifeMs);
  expect(target.handle(as("a")).status).toBe(200);
});

test("the session unused for longest makes room for a new one", () => {
  const target = engine();
  for (let index = 0; index < mostSessions; index++) target.use(`s${index}`);
  target.use("s0");
  target.use("new");
  const names = target.sessions.list().map(({ name }) => name);
  expect(names).toHaveLength(mostSessions);
  expect(names.slice(0, 2)).toEqual(["new", "s0"]);
  expect(names).not.toContain("s1");
});

test("an ended session starts over", () => {
  const target = engine();
  target.use("a").setOverride("login", "down");
  target.use("b").setOverride("login", "down");
  target.sessions.end("a");
  expect(target.handle(as("a")).status).toBe(200);
  target.sessions.endAll();
  expect(target.sessions.list()).toEqual([]);
});

test("loading files again reaches every session", () => {
  const target = engine();
  target.use("a").setOverride("login", "down");
  target.use("a").writeState("cart", [{ id: "mine" }]);
  target.load(
    project(
      [login.replace("ok: {}, down: { status: 500 }", "ok: {}"), add],
      { presets },
      [...stores, { name: "orders" }],
    ),
  );
  expect(target.peek("a").overrides).toEqual({});
  expect(target.peek("a").readState("cart")).toEqual([{ id: "mine" }]);
  expect(target.peek("a").stateNames).toEqual(["cart", "orders"]);
  expect(target.use("new").stateNames).toEqual(["cart", "orders"]);
});

test("the log says which session sent a request, and one can be cleared", async () => {
  const target = engine();
  const server = await startServer(target, 0);
  try {
    const send = (headers = {}) => fetch(`${server.url}/login`, { headers });
    await send({ "X-Mockvia-Session": "a" });
    await send({ Cookie: "mockvia_session=b" });
    await send();
  } finally {
    await server.close();
  }
  const sessions = () => target.log.entries.map(({ session }) => session);
  expect(sessions()).toEqual(["a", "b", undefined]);
  expect(target.log.toHar().log.entries[0]?._mockvia.session).toBe("a");
  target.log.clear("a");
  expect(sessions()).toEqual(["b", undefined]);
});

test("the real API does not see the session", () => {
  expect(
    withoutOwnHeaders([
      ["X-Mockvia-Session", "a"],
      ["Cookie", "mockvia_session=a; sid=1;  b=2"],
      ["cookie", "mockvia_session=a"],
      ["Cookie", "sid=1;b=2"],
      ["X-Text", "mockvia_session=a; b"],
    ]),
  ).toEqual([
    ["Cookie", "sid=1;  b=2"],
    ["Cookie", "sid=1;b=2"],
    ["X-Text", "mockvia_session=a; b"],
  ]);
});
