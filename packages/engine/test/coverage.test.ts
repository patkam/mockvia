import { expect, test } from "vitest";
import { engineOf, get, post, project } from "./project.js";

const login = `
id: login
method: POST
url: /login
default: failed
responses: { ok: {}, failed: { status: 401 }, down: { status: 500 } }
matchers:
  - { id: right, body: { fields: { password: "1234" } }, response: ok }
  - { id: wrong, body: { fields: { password: "12345" } }, response: failed }
  - { id: unwired, body: { fields: { password: "1" } } }
`;
const signIn = (password: string) => post("/login", { password });

test("counts how often each wire answered, and shows the unused ones", () => {
  const engine = engineOf([login]);
  engine.handle(signIn("1234"));
  engine.handle(signIn("1234"));
  engine.handle(signIn("?"));
  engine.handle(get("/none"));
  expect(engine.shared.coverage.mocks).toEqual([
    {
      mock: "login",
      method: "POST",
      url: "/login",
      wires: [
        { matcher: "right", response: "ok", count: 2 },
        { matcher: "wrong", response: "failed", count: 0 },
        { matcher: null, response: "failed", count: 1 },
      ],
      overrides: [],
    },
  ]);
});

test("a forced response is not counted as its wire", () => {
  const engine = engineOf([login]);
  engine.shared.setOverride("login", "ok");
  engine.handle(signIn("1234"));
  const [mock] = engine.shared.coverage.mocks;
  expect(mock?.wires.map(({ count }) => count)).toEqual([0, 0, 0]);
  expect(mock?.overrides).toEqual([{ response: "ok", count: 1 }]);
});

test("trying a request does not count", () => {
  const engine = engineOf([login]);
  engine.match(signIn("1234"));
  engine.preview(signIn("1234"));
  expect(engine.shared.coverage.mocks[0]?.wires[0]?.count).toBe(0);
});

test("a new session starts from zero", async () => {
  const engine = engineOf([login]);
  const { startedAt } = engine.shared.coverage;
  engine.handle(signIn("1234"));
  await new Promise((resolve) => setTimeout(resolve, 5));
  engine.shared.startCoverage();
  expect(engine.shared.coverage.mocks[0]?.wires[0]?.count).toBe(0);
  expect(engine.shared.coverage.startedAt > startedAt).toBe(true);
});

test("counts stay when files reload, except on a wire that changed", () => {
  const engine = engineOf([login]);
  engine.handle(signIn("1234"));
  engine.handle(signIn("?"));
  engine.load(project([login.replace("default: failed", "default: down")]));
  expect(
    engine.shared.coverage.mocks[0]?.wires.map(({ count }) => count),
  ).toEqual([1, 0, 0]);
});
