import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { cliIn, freePort, serveShop, shopCopy } from "./open-cli.js";

it("serves the example, reads edits by itself and closes both ports", async () => {
  const { folder, url, control, server, send, stop, running } =
    await serveShop();
  expect(server.out[0]).toBe("shop-demo: 8 mock");
  const login = { username: "user", password: "1234" };
  expect((await send("/login", login)).status).toBe(200);
  expect((await send("/login", { ...login, password: "x" })).status).toBe(401);
  expect((await fetch(`${control}/__mockvia/health`)).status).toBe(200);

  const file = join(folder, "routes/new.yaml");
  await writeFile(file, "id: new\nmethod: GET\n");
  await vi.waitFor(
    () => expect(server.errors.join("\n")).toContain("new.yaml"),
    5000,
  );
  const health = await fetch(`${control}/__mockvia/health`);
  expect((await health.json()).problems.length).toBeGreaterThan(0);
  await writeFile(
    file,
    "id: new\nmethod: GET\nurl: /new\ndefault: ok\nresponses: { ok: {} }\n",
  );
  await vi.waitFor(
    async () => expect((await fetch(`${url}/new`)).status).toBe(200),
    5000,
  );
  expect(server.out).toContain("โหลดไฟล์ใหม่แล้ว");

  stop();
  expect(await running).toBe(0);
  await expect(fetch(url)).rejects.toThrow();
  await expect(fetch(control)).rejects.toThrow();
});

it("explains why it cannot serve", async () => {
  const { control } = await serveShop();
  const folder = await shopCopy();
  const { mockvia } = cliIn(folder);
  const taken = new URL(control).port;
  const port = String(await freePort());
  for (const [args, text] of [
    [["--port", "x"], "--port"],
    [["--control-port", "70000"], "--control-port"],
    [["--port", port, "--control-port", taken], "controlPort"],
    [["none"], "mockvia.yaml"],
    [["a", "b"], "ใส่ค่าเกินมา"],
  ] as const) {
    const { code, errors } = await mockvia("serve", ...args);
    expect(code).toBe(2);
    expect(errors).toContain(text);
  }
  await expect(fetch(`http://127.0.0.1:${port}`)).rejects.toThrow();
});

it("forces a response, applies a preset and resets", async () => {
  const { mockvia, send } = await serveShop();
  const order = async () => (await send("/orders", {})).status;
  expect(await mockvia("override", "post-orders", "error-500")).toMatchObject({
    code: 0,
    out: expect.stringContaining("error-500"),
  });
  expect(await order()).toBe(500);
  expect((await mockvia("reset")).code).toBe(0);
  expect(await order()).toBe(200);
  expect((await mockvia("preset", "apply", "ระบบล่ม")).out).toContain(
    "post-orders → error-500",
  );
  expect(await order()).toBe(500);
});

it("controls one session and leaves the others alone", async () => {
  const { mockvia, url } = await serveShop();
  const order = async (headers = {}) =>
    (await fetch(`${url}/orders`, { method: "POST", body: "{}", headers }))
      .status;
  const own = { "X-Mockvia-Session": "a" };
  const session = ["--session", "a"];
  const forced = await mockvia(
    ...["override", "post-orders", "error-500", ...session],
  );
  expect(forced.out).toContain("session a: post-orders");
  expect([await order(own), await order()]).toEqual([500, 200]);
  expect((await mockvia("match", "POST", "/orders", ...session)).out).toContain(
    "response: error-500 (override)",
  );
  await mockvia("reset");
  expect(await order(own)).toBe(500);
  await mockvia("reset", ...session);
  expect(await order(own)).toBe(200);
  expect(await mockvia("reset", "--session", "ก")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("session"),
  });
});

it("puts the state back", async () => {
  const { mockvia, send, url } = await serveShop();
  const count = async () => (await (await fetch(`${url}/cart`)).json()).count;
  await send("/cart", { id: "a", name: "หมวก" });
  expect(await count()).toBe(1);
  expect((await mockvia("state", "reset", "cart")).out).toContain("cart");
  expect(await count()).toBe(0);
  await send("/cart", { id: "a", name: "หมวก" });
  expect((await mockvia("state", "reset")).code).toBe(0);
  expect(await count()).toBe(0);
});

it("shows which row of a group did not match", async () => {
  const { mockvia, folder } = await serveShop();
  await writeFile(
    join(folder, "routes/typed.yaml"),
    `id: typed
method: GET
url: /typed
responses: { ok: {} }
matchers:
  - id: vip
    query: { name: xxx }
    groups:
      - any:
          - { query: type, is: vip }
          - { all: [{ query: type, is: gold }, { query: age, is: 18 }] }
          - { text: { regex: x } }
    response: ok
`,
  );
  await vi.waitFor(
    async () =>
      expect((await mockvia("match", "GET", "/typed")).out).toContain("typed"),
    5000,
  );
  const { out } = await mockvia("match", "GET", "/typed?name=xxx&type=gold");
  expect(out).toContain(`  ✗ vip
      ✗ ตรงข้อใดข้อหนึ่ง
        ✗ query type ต้องเป็น "vip" แต่ได้ "gold"
        ✗ ตรงทุกข้อ
          ✓ query type "gold"
          ✗ query age ไม่มีใน request
        ✗ body "" ไม่ตรงกับ regex x`);
  expect(out).not.toContain("query name");
});

it("tells which response a request gets, and why the others do not match", async () => {
  const { folder, mockvia, send, control } = await serveShop();
  const login = { username: "user", password: "12345" };
  await writeFile(join(folder, "login.json"), JSON.stringify(login));
  const { code, out } = await mockvia(
    ...["match", "POST", "/login", "--body", "login.json"],
    ...["--header", "X-Team: qa"],
  );
  expect(code).toBe(0);
  expect(out).toContain("mock: post-login");
  expect(out).toMatch(/✗ right-password\n.*password/);
  expect(out).toContain("✓ wrong-password\nresponse: unauthorized-401");
  await send("/login", login);
  const log = await (await fetch(`${control}/__mockvia/log`)).json();
  expect(log.entries).toHaveLength(1);
  expect(log.entries[0].response).toBe("unauthorized-401");

  expect((await mockvia("match", "POST", "/orders")).out).toContain(
    "response: ok-200 (default)",
  );
  await mockvia("override", "post-orders", "slow");
  expect((await mockvia("match", "POST", "/orders")).out).toContain(
    "response: slow (override)",
  );
  expect(await mockvia("match", "GET", "/none")).toMatchObject({
    code: 1,
    out: "ไม่มี mock ที่ตรง\nไม่มี response ที่ตรง",
  });
});

it("sends a body that is not JSON as it is, and refuses what it cannot read", async () => {
  const { folder, mockvia } = await serveShop();
  await writeFile(join(folder, "a.txt"), "plain");
  const match = (...args: string[]) =>
    mockvia("match", "POST", "/orders", ...args);
  expect((await match("--body", "a.txt")).code).toBe(0);
  expect(await match("--body", "none.txt")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("none.txt"),
  });
  expect(await match("--header", "wrong")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("--header"),
  });
});

it("explains a wrong name, address or number of values", async () => {
  const { folder, mockvia } = await serveShop();
  for (const args of [
    ["override", "post-order", "ok-200"],
    ["override", "post-orders", "ok"],
    ["override", "post-orders"],
    ["preset", "apply", "none"],
    ["state", "reset", "none"],
    ["reset", "extra"],
  ]) {
    const { code, errors } = await mockvia(...args);
    expect(code).toBe(2);
    expect(errors).toMatch(/\p{Script=Thai}/u);
  }
  expect(await cliIn(folder).mockvia("reset", "--url", "x")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("--url"),
  });
});

it("finds the control port in mockvia.yaml", async () => {
  const { folder, control } = await serveShop();
  const { port } = new URL(control);
  await writeFile(
    join(folder, "mockvia.yaml"),
    `name: a\ncontrolPort: ${port}\n`,
  );
  expect((await cliIn(folder).mockvia("reset")).code).toBe(0);
  await writeFile(join(folder, "mockvia.yaml"), "name: a\ncontrolPort: 1\n");
  expect(await cliIn(folder).mockvia("reset")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("mockvia serve"),
  });
});
