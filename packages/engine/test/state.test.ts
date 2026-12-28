import { expect, test } from "vitest";
import { engineOf, get, post } from "./project.js";

const postCart = `
id: post-cart
method: POST
url: /cart
state: cart
default: added
responses:
  added:
    status: 201
    state: { add: "{{body}}" }
    body: { ok: true, count: "{{state.cart.count}}" }
`;
const getCart = `
id: get-cart
method: GET
url: /cart
state: cart
default: list
responses:
  list: { status: 200, body: { items: "{{state.cart}}" } }
`;
const cartItem = `
id: cart-item
method: ANY
url: /cart/:id
state: cart
default: one
responses:
  one: { body: { item: "{{state.cart[params.id]}}", qty: "{{state.cart[params.id].qty | 0}}" } }
  patched: { state: { update: { key: "{{params.id}}" } } }
  sold: { state: { update: { key: "{{params.id}}", value: { sold: true, id: hacked } } } }
  gone: { status: 204, state: { remove: "{{params.id}}" } }
  empty: { state: { clear: true } }
  missing: { status: 404 }
matchers:
  - { id: not-there, headers: { x-strict: "1" }, state: { missing: "{{params.id}}" }, response: missing }
  - { id: patch, headers: { x-do: patch }, response: patched }
  - { id: sell, headers: { x-do: sell }, response: sold }
  - { id: remove, headers: { x-do: remove }, response: gone }
  - { id: clear, headers: { x-do: clear }, response: empty }
`;
const mocks = [postCart, getCart, cartItem];
const items = (engine: ReturnType<typeof engineOf>) =>
  JSON.parse(engine.handle(get("/cart")).body ?? "").items;
const act = (action: string, id: string, body: unknown = {}) => ({
  ...post(`/cart/${id}`, body),
  headers: { "x-do": action },
});

test("what POST adds is what GET lists", () => {
  const engine = engineOf(mocks, {}, [{}]);
  expect(items(engine)).toEqual([]);
  const first = engine.handle(post("/cart", { id: 1, name: "ปากกา" }));
  expect(first).toMatchObject({
    status: 201,
    body: '{"ok":true,"count":1}',
    stateChange: { store: "cart", action: "add", key: "1" },
  });
  engine.handle(post("/cart", { id: "b" }));
  expect(items(engine)).toEqual([{ id: 1, name: "ปากกา" }, { id: "b" }]);
});

test("an item without a key gets one", () => {
  const engine = engineOf(mocks, {}, [{}]);
  engine.handle(post("/cart", { sku: "a" }));
  engine.handle(post("/cart", { sku: "a" }));
  const [first, second] = items(engine);
  expect(first).toEqual({
    sku: "a",
    id: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
  expect(second.id).not.toBe(first.id);
});

test("items are read, changed and removed by key", () => {
  const engine = engineOf(mocks, {}, [
    { seed: [{ id: 1, qty: 2 }, { id: 2 }] },
  ]);
  expect(engine.handle(get("/cart/1")).body).toBe(
    '{"item":{"id":1,"qty":2},"qty":2}',
  );
  expect(engine.handle(act("patch", "1", { qty: 5 })).stateChange).toEqual({
    store: "cart",
    action: "update",
    key: "1",
  });
  engine.handle(act("sell", "2"));
  expect(items(engine)).toEqual([
    { id: 1, qty: 5 },
    { id: 2, sold: true },
  ]);
  expect(engine.handle(act("remove", "1")).stateChange?.action).toBe("remove");
  expect(items(engine)).toEqual([{ id: 2, sold: true }]);
  expect(engine.handle(act("clear", "x")).stateChange).toEqual({
    store: "cart",
    action: "clear",
  });
  expect(items(engine)).toEqual([]);
});

test.each(["patch", "remove"])("%s of a missing item only warns", (action) => {
  const engine = engineOf(mocks, {}, [{}]);
  const { stateChange, warnings } = engine.handle(act(action, "9"));
  expect(stateChange).toBeUndefined();
  expect(warnings).toEqual([expect.stringContaining('ไม่มีรายการ "9"')]);
});

test("a matcher can look at the store", () => {
  const strict = { ...get("/cart/1"), headers: { "x-strict": "1" } };
  const engine = engineOf(mocks, {}, [{ seed: [{ id: 1 }] }]);
  expect(engine.match(strict)).toMatchObject({
    response: "one",
    tried: [
      {
        id: "not-there",
        mismatches: [{ part: "state", message: 'มีรายการ "1" ใน store แล้ว' }],
      },
      {},
      {},
      {},
      {},
    ],
  });
  engine.shared.writeState("cart", []);
  expect(engine.match(strict).response).toBe("missing");
});

test.each([
  ["empty: true", [], [{ id: 1 }], "store มี 1 รายการ แต่ต้องว่าง"],
  ["empty: false", [{ id: 1 }], [], "store ว่าง แต่ต้องมีรายการ"],
  ['has: "{{query.id}}"', [{ id: 1 }], [], 'ไม่มีรายการ "1" ใน store'],
])("the state condition %s", (condition, right, wrong, message) => {
  const engine = engineOf(
    [
      `id: m\nmethod: GET\nurl: /m\nstate: cart\nresponses: { ok: {} }\nmatchers: [{ id: one, state: { ${condition} }, response: ok }]\n`,
    ],
    {},
    [{}],
  );
  engine.shared.writeState("cart", right);
  expect(engine.match(get("/m?id=1")).matcher).toBe("one");
  engine.shared.writeState("cart", wrong);
  expect(engine.match(get("/m?id=1")).tried[0]?.mismatches).toEqual([
    { part: "state", message },
  ]);
});

test.each<[unknown, number, string, string]>([
  [{ id: 1 }, 409, "STATE_ITEM_EXISTS", "แล้ว"],
  [{ id: 2 }, 507, "STATE_FULL", "เต็มแล้วที่ 1 รายการ"],
  [[1], 400, "STATE_ITEM_INVALID", "ต้องเป็น JSON object"],
  [{ id: { a: 1 } }, 400, "STATE_ITEM_INVALID", "ต้องเป็นข้อความหรือตัวเลข"],
])("adding %j to a full store answers %i", (body, status, code, message) => {
  const engine = engineOf(mocks, {}, [{ limit: 1, seed: [{ id: 1 }] }]);
  const result = engine.handle(post("/cart", body));
  expect(result.status).toBe(status);
  expect(JSON.parse(result.body ?? "").error).toEqual({
    code,
    message: expect.stringContaining(message),
  });
  expect(result.warnings).toHaveLength(1);
  expect(engine.shared.readState("cart")).toEqual([{ id: 1 }]);
});

test("an update must be an object", () => {
  const engine = engineOf(mocks, {}, [{ seed: [{ id: 1 }] }]);
  expect(engine.handle(act("patch", "1", [1])).status).toBe(400);
});

test("reset goes back to the seed, one store or all", () => {
  const seed = [{ id: 1 }];
  const engine = engineOf(mocks, {}, [{ seed }, { name: "orders" }]);
  engine.shared.writeState("orders", [{ id: 5 }]);
  engine.shared.writeState("cart", [{ id: 9 }]);
  engine.shared.resetState("cart");
  expect(engine.shared.readState("cart")).toEqual(seed);
  expect(engine.shared.readState("orders")).toEqual([{ id: 5 }]);
  engine.shared.resetState();
  expect(engine.shared.readState("orders")).toEqual([]);
  expect(engine.shared.stateNames).toEqual(["cart", "orders"]);
});

test("a wrong list or store name is refused", () => {
  const engine = engineOf(mocks, {}, [{}]);
  expect(() => engine.shared.writeState("cart", [{ name: "x" }])).toThrow(
    'store "cart": รายการที่ 1 ต้องเป็น object',
  );
  expect(() => engine.shared.readState("cat")).toThrow(
    'ไม่มี store "cat" ที่มีคือ cart หมายถึง "cart" ใช่ไหม',
  );
});

test("a preview shows the change but does not keep it", () => {
  const engine = engineOf(mocks, {}, [{}]);
  expect(engine.preview(post("/cart", { id: 1 })).body).toBe(
    '{"ok":true,"count":1}',
  );
  expect(items(engine)).toEqual([]);
});
