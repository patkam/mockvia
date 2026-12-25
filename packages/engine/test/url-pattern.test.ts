import { expect, test } from "vitest";
import { engineOf, get } from "./project.js";

const route = (id: string, url: string, rest = "method: GET") =>
  `id: ${id}\nurl: ${url}\n${rest}\nresponses: { ok: {} }\ndefault: ok\n`;

const mockFor = (routes: string[], path: string) =>
  engineOf(routes).match(get(path)).mock;

test.each([
  ["/orders", "/orders", {}],
  ["/", "/", {}],
  ["/", "/?a=1", {}],
  ["/orders", "/orders?id=1#top", {}],
  ["/orders", "http://127.0.0.1:4000/orders?a=/b", {}],
  ["/ผู้ใช้/:id", `/${encodeURIComponent("ผู้ใช้")}/a%2Fb`, { id: "a/b" }],
  ["/a%20b", "/a%20b", {}],
  ["/orders/:id", "/orders/123", { id: "123" }],
  ["/a/:x/b/:y", "/a/1/b/2", { x: "1", y: "2" }],
  ["/files/*", "/files/a/b.png", {}],
  ["/files/*", "/files/", {}],
  ["/u/:id/*", "/u/7/x/y", { id: "7" }],
  ["/bad/:id", "/bad/%zz", { id: "%zz" }],
  ['{ regex: "^/orders/\\\\d+$" }', "/orders/123?x=1", {}],
  ['{ regex: "/orders/\\\\d+" }', "/orders/123", {}],
  ['{ regex: "/ORDERS", ignoreCase: true }', "/orders", {}],
])("%s matches %s", (pattern, path, params) => {
  expect(engineOf([route("m", pattern)]).match(get(path))).toMatchObject({
    mock: "m",
    params,
  });
});

test.each([
  ["/orders", "/orders/"],
  ["/orders", "/Orders"],
  ["/orders/:id", "/orders"],
  ["/orders/:id", "/orders/"],
  ["/orders/:id", "/orders/1/items"],
  ["/files/*", "/files"],
  ['{ regex: "/orders/\\\\d+" }', "/orders/123/items"],
  ['{ regex: "/orders/\\\\d+" }', "/v1/orders/123"],
  ['{ regex: "/ORDERS" }', "/orders"],
])("%s does not match %s", (pattern, path) => {
  expect(engineOf([route("m", pattern)]).match(get(path))).toEqual({
    outcome: "no-mock",
    params: {},
    tried: [],
  });
});

test("exact comes before params, then wildcard, then regex", () => {
  const routes = [
    route("regex", '{ regex: "/orders/.*" }'),
    route("wildcard", "/orders/*"),
    route("param", "/orders/:id"),
    route("exact", "/orders/123"),
  ];
  const order = ["exact", "param", "wildcard", "regex"];
  for (const [index, id] of order.entries()) {
    const left = routes.filter(
      (text) =>
        !order.slice(0, index).some((gone) => text.includes(`id: ${gone}`)),
    );
    expect(mockFor(left, "/orders/123")).toBe(id);
  }
});

test("the more specific of two patterns of the same kind wins", () => {
  const routes = [
    route("late", "/:kind/123"),
    route("early", "/orders/:id"),
    route("short", "/files/*"),
    route("long", "/files/img/*"),
  ];
  expect(mockFor(routes, "/orders/123")).toBe("early");
  expect(mockFor(routes, "/files/img/a.png")).toBe("long");
  expect(mockFor(routes, "/files/a.png")).toBe("short");
});

test("regexes are tried in the order of the list", () => {
  const first = route("first", '{ regex: "/a.*" }', "method: ANY");
  const second = route("second", '{ regex: "/ab" }');
  expect(mockFor([first, second], "/ab")).toBe("first");
  expect(mockFor([second, first], "/ab")).toBe("second");
});

test("a method is matched exactly, and before ANY on the same URL", () => {
  const engine = engineOf([
    route("any", "/a", "method: ANY"),
    route("get", "/a"),
  ]);
  expect(engine.match(get("/a")).mock).toBe("get");
  expect(engine.match({ method: "delete", url: "/a" }).mock).toBe("any");
  expect(
    engineOf([route("get", "/a")]).match({ method: "HEAD", url: "/a" }).outcome,
  ).toBe("no-mock");
});
