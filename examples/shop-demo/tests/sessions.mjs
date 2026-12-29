import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

const {
  MOCKS_URL: mocks = "http://127.0.0.1:4000",
  CONTROL_URL: control = "http://127.0.0.1:4100",
  MOCKVIA_TOKEN: token,
} = process.env;

function openSession() {
  const session = randomUUID();
  const set = async (path, body) => {
    const reply = await fetch(
      `${control}/__mockvia/${path}?session=${session}`,
      {
        method: "PUT",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: JSON.stringify(body),
      },
    );
    assert.equal(reply.status, 200, await reply.text());
  };
  return {
    force: (mock, response) => set(`routes/${mock}/override`, { response }),
    apply: (name) => set("preset", { name }),
    call: (method, path, body) =>
      fetch(`${mocks}${path}`, {
        method,
        headers: { "X-Mockvia-Session": session },
        ...(body && { body: JSON.stringify(body) }),
      }),
  };
}

describe("shop", { concurrency: true }, () => {
  it("places an order", async () => {
    const { call } = openSession();
    const reply = await call("POST", "/orders", {});
    assert.equal((await reply.json()).status, "confirmed");
  });

  it("shows an error when only the order fails", async () => {
    const { force, call } = openSession();
    await force("post-orders", "error-500");
    assert.equal((await call("POST", "/orders", {})).status, 500);
    assert.equal((await call("GET", "/cart")).status, 200);
  });

  it("shows an error when the whole system is down", async () => {
    const { apply, call } = openSession();
    await apply("ระบบล่ม");
    assert.equal((await call("POST", "/orders", {})).status, 500);
    assert.equal((await call("GET", "/cart")).status, 500);
  });

  it("waits for a slow order", async () => {
    const { force, call } = openSession();
    await force("post-orders", "slow");
    const start = performance.now();
    assert.equal((await call("POST", "/orders", {})).status, 200);
    assert.ok(performance.now() - start > 4900);
  });

  it("keeps a cart of its own", async () => {
    const { call } = openSession();
    await call("POST", "/cart", { id: "tea", name: "ชา" });
    const cart = await (await call("GET", "/cart")).json();
    assert.deepEqual(cart.items, [{ id: "tea", name: "ชา" }]);
  });
});
