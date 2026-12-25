import { expect, test } from "vitest";
import { EngineError, matchHeader } from "../src/index.js";
import { engineOf, get, project } from "./project.js";

const mock = (id: string, responses = "ok: {}, down: { status: 500 }") =>
  `id: ${id}\nmethod: GET\nurl: /${id}\ndefault: ok\nresponses: { ${responses} }\nmatchers: [{ id: one, query: { a: 1 }, response: ok }]\n`;
const presets = { ระบบล่ม: { a: "down", b: "down" }, บางส่วน: { a: "down" } };
const engine = () => engineOf([mock("a"), mock("b"), mock("c")], { presets });
type Engine = ReturnType<typeof engine>;
const statuses = (target: Engine) =>
  ["/a?a=1", "/b", "/c"].map((url) => target.handle(get(url)).status);

function codeOf(action: () => unknown) {
  try {
    action();
  } catch (error) {
    if (error instanceof EngineError) return [error.code, error.message];
    throw error;
  }
  return undefined;
}

test("an override wins over the matchers until it is cleared", () => {
  const target = engine();
  target.setOverride("a", "down");
  expect(target.match(get("/a?a=1"))).toEqual({
    outcome: "override",
    mock: "a",
    response: "down",
    params: {},
    tried: [],
  });
  expect(target.overrides).toEqual({ a: "down" });
  target.clearOverride("a");
  expect(target.match(get("/a?a=1")).matcher).toBe("one");
});

test("a preset changes its mocks and frees the others", () => {
  const target = engine();
  target.setOverride("c", "down");
  target.applyPreset("ระบบล่ม");
  expect(statuses(target)).toEqual([500, 500, 200]);
  target.applyPreset("บางส่วน");
  expect(statuses(target)).toEqual([500, 200, 200]);
  target.resetOverrides();
  expect(statuses(target)).toEqual([200, 200, 200]);
  expect(target.activePreset).toBeUndefined();
});

test("the active preset knows when it was changed", () => {
  const target = engine();
  target.applyPreset("ระบบล่ม");
  expect(target.activePreset).toEqual({ name: "ระบบล่ม", modified: false });
  target.setOverride("b", "ok");
  expect(target.activePreset?.modified).toBe(true);
  target.setOverride("b", "down");
  expect(target.activePreset?.modified).toBe(false);
  target.clearOverride("b");
  expect(target.activePreset?.modified).toBe(true);
});

test("a wrong name lists what exists", () => {
  const target = engine();
  expect(codeOf(() => target.setOverride("a", "dwn"))).toEqual([
    "RESPONSE_NOT_FOUND",
    'ไม่มี response ใน mock "a" ชื่อ "dwn" ที่มีคือ ok, down หมายถึง "down" ใช่ไหม',
  ]);
  expect(codeOf(() => target.clearOverride("zzz"))?.[0]).toBe("MOCK_NOT_FOUND");
  expect(codeOf(() => target.applyPreset("x"))?.[0]).toBe("PRESET_NOT_FOUND");
  expect(codeOf(() => engineOf([]).applyPreset("x"))?.[1]).toContain(
    "ตอนนี้ยังไม่มีเลย",
  );
  expect(target.overrides).toEqual({});
});

test("loading again keeps the overrides and state that still make sense", () => {
  const target = engineOf([mock("a"), mock("b"), mock("c")], { presets }, [
    { seed: [{ id: 1 }] },
    { name: "orders" },
  ]);
  target.applyPreset("ระบบล่ม");
  target.writeState("cart", [{ id: 2 }]);
  target.writeState("orders", [{ id: 3 }]);
  target.load(
    project([mock("a"), mock("b", "ok: {}")], {}, [
      { seed: [{ id: 1 }] },
      { name: "orders", seed: [{ id: 9 }] },
    ]),
  );
  expect(target.overrides).toEqual({ a: "down" });
  expect(target.activePreset).toBeUndefined();
  expect(target.mocks.map(({ id }) => id)).toEqual(["a", "b"]);
  expect(target.readState("cart")).toEqual([{ id: 2 }]);
  expect(target.readState("orders")).toEqual([{ id: 9 }]);
});

test("the match header says how the response was chosen", () => {
  const target = engineOf([
    mock("a"),
    "id: b\nmethod: GET\nurl: /b\nresponses: {}\n",
  ]);
  const header = (url: string) => matchHeader(target.match(get(url)));
  expect(header("/a?a=1")).toBe("a; matcher=one; response=ok");
  expect(header("/a")).toBe("a; default; response=ok");
  expect(header("/b")).toBe("b; none");
  expect(header("/x")).toBe("none");
  target.setOverride("a", "down");
  expect(header("/a")).toBe("a; override; response=down");
});
