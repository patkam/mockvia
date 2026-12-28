import { expect, it } from "vitest";
import { fileIn, openMcp, serve, shopCopy } from "./open-mcp.js";

const signIn = {
  id: "sign-in",
  method: "POST",
  url: "/sign-in",
  default: "wrong",
  responses: {
    ok: { status: 200, body: { token: "t" } },
    wrong: { status: 401, body: { message: "รหัสผ่านผิด" } },
  },
  matchers: [
    {
      id: "right",
      body: { fields: { username: "user", password: "1234" } },
      response: "ok",
    },
  ],
};

it("creates a login with two matchers that the mock server answers at once", async () => {
  const folder = await shopCopy();
  const { url, control } = await serve(folder);
  const { call, read } = await openMcp(folder, { control });
  const made = await call("create_mock", {
    ...signIn,
    matchers: [
      ...signIn.matchers,
      {
        id: "locked",
        body: { fields: { username: "locked" } },
        response: "wrong",
      },
    ],
  });
  expect(made).toMatch(/^--- \/dev\/null\n\+\+\+ routes\/sign-in.yaml\n/);
  expect(made).toContain("+  - id: locked");
  expect(made).toContain(`mock server ที่ ${url} ใช้ไฟล์ใหม่แล้ว`);
  const send = async (password: string) => {
    const reply = await fetch(`${url}/sign-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "user", password }),
    });
    return reply.status;
  };
  expect(await send("1234")).toBe(200);
  expect(await send("12345")).toBe(401);
  const answer = await read("match_request", {
    method: "post",
    url: "/sign-in",
    body: { username: "locked" },
  });
  expect(answer).toMatchObject({ matcher: "locked", response: "wrong" });
});

it("changes one part of a mock at a time and keeps comments", async () => {
  const folder = await shopCopy();
  const { text, write } = fileIn(folder);
  const { call, read, refusal } = await openMcp(folder);
  await call("create_mock", signIn);
  await write(
    "routes/sign-in.yaml",
    (await text("routes/sign-in.yaml")).replace(
      "url: /sign-in",
      "url: /sign-in # ของทีม web",
    ),
  );
  const mock = "sign-in";
  const now = async () => (await read("get_mock", { mock })).mock;
  const matcherIds = async () =>
    (await now()).matchers.map(({ id }: { id: string }) => id);

  await call("save_response", { mock, id: "down", response: { status: 500 } });
  const vip = { id: "vip", query: { type: "vip" } };
  expect(await call("save_matcher", { mock, matcher: vip })).toContain(
    "คำเตือน: routes/sign-in.yaml:",
  );
  await call("connect_wire", { mock, matcher: "vip", response: "down" });
  expect(await matcherIds()).toEqual(["right", "vip"]);
  await call("save_matcher", {
    mock,
    matcher: { ...vip, response: "down" },
    before: "right",
  });
  expect(await matcherIds()).toEqual(["vip", "right"]);
  await call("save_matcher", {
    mock,
    matcher: { ...vip, query: { type: "gold" }, response: "down" },
  });
  expect((await now()).matchers[0].query).toEqual({ type: "gold" });
  await call("connect_wire", { mock, matcher: null, response: "down" });
  expect((await now()).default).toBe("down");
  await call("connect_wire", { mock, matcher: null, response: null });
  expect((await now()).default).toBeUndefined();

  expect(
    await refusal("delete_response", { mock, response: "down" }),
  ).toContain("vip");
  await call("delete_matcher", { mock, matcher: "vip" });
  await call("delete_response", { mock, response: "down" });
  expect(Object.keys((await now()).responses)).toEqual(["ok", "wrong"]);

  await call("update_mock", { mock, method: "PUT", order: 2 });
  await call("update_mock", { mock, newId: "enter", order: null });
  const file = await text("routes/enter.yaml");
  expect(file).toContain("# ของทีม web");
  expect(file).toContain("method: PUT");
  expect(file).not.toContain("order");
  expect(await refusal("get_mock", { mock })).toContain('ไม่มี mock "sign-in"');
  expect(await call("update_mock", { mock: "enter", method: "PUT" })).toBe(
    "ไม่มีอะไรเปลี่ยน ไฟล์เป็นแบบนี้อยู่แล้ว",
  );
});

it("saves nothing when the result would be broken", async () => {
  const folder = await shopCopy();
  const { text } = fileIn(folder);
  const { call, refusal } = await openMcp(folder);
  await call("create_mock", signIn);
  const mock = "sign-in";
  const before = await text("routes/sign-in.yaml");
  const settings = await text("mockvia.yaml");
  const matcher = { id: "x", query: { a: "1" } };
  expect(
    await refusal("save_matcher", {
      mock,
      matcher: { ...matcher, response: "okay" },
    }),
  ).toMatch(/^routes\/sign-in\.yaml:\d+ ไม่มี response "okay"/);
  expect(
    await refusal("save_matcher", { mock, matcher, before: "x" }),
  ).toContain("before");
  expect(
    await refusal("save_matcher", { mock, matcher, before: "none" }),
  ).toContain('ไม่มี matcher "none"');
  expect(
    await refusal("connect_wire", { mock, matcher: "right", response: "no" }),
  ).toContain('ไม่มี response "no"');
  expect(await refusal("delete_response", { mock, response: "no" })).toContain(
    'ไม่มี response "no"',
  );
  expect(await refusal("create_mock", signIn)).toContain("แล้ว");
  expect(await refusal("create_mock", { ...signIn, id: "../x" })).toContain(
    "at id",
  );
  expect(
    await refusal("save_preset", { name: "ล่ม", overrides: { nope: "a" } }),
  ).toContain('mock "nope"');
  expect(await refusal("delete_preset", { name: "ไม่มี" })).toContain("ไม่มี");
  expect(await text("routes/sign-in.yaml")).toBe(before);
  expect(await text("mockvia.yaml")).toBe(settings);
});

it("puts a new file away when the project does not load with it", async () => {
  const folder = await shopCopy();
  const { text } = fileIn(folder);
  const { refusal } = await openMcp(folder);
  await fileIn(folder).write("routes/broken.yaml", "id: other\n");
  expect(await refusal("create_mock", signIn)).toContain("routes/broken.yaml");
  await expect(text("routes/sign-in.yaml")).rejects.toThrow("ENOENT");
});

it("saves and deletes presets and mocks", async () => {
  const folder = await shopCopy();
  const { text } = fileIn(folder);
  const { call, read } = await openMcp(folder);
  await call("create_mock", signIn);
  const preset = { name: "เข้าไม่ได้", overrides: { "sign-in": "wrong" } };
  const saved = await call("save_preset", preset);
  expect(saved).toMatch(/^--- mockvia\.yaml\n/);
  await call("save_preset", { ...preset, overrides: { "sign-in": "ok" } });
  expect((await read("list_mocks")).presets).toMatchObject({
    เข้าไม่ได้: { "sign-in": "ok" },
  });
  const gone = await call("delete_mock", { mock: "sign-in" });
  expect(gone).toContain("+++ /dev/null");
  expect(gone).toContain("+++ mockvia.yaml");
  await expect(text("routes/sign-in.yaml")).rejects.toThrow("ENOENT");
  await call("delete_preset", { name: "เข้าไม่ได้" });
  expect(await text("mockvia.yaml")).not.toContain("เข้าไม่ได้");
});

it("runs edits that arrive together one after another", async () => {
  const folder = await shopCopy();
  const { call, read } = await openMcp(folder);
  await call("create_mock", signIn);
  const ids = ["a", "b", "c", "d"];
  await Promise.all(
    ids.map((id) =>
      call("save_response", { mock: "sign-in", id, response: {} }),
    ),
  );
  const { mock } = await read("get_mock", { mock: "sign-in" });
  expect(Object.keys(mock.responses)).toEqual(["ok", "wrong", ...ids]);
});

it("starts from a project with no presets and a mock with no matchers", async () => {
  const folder = await shopCopy();
  await fileIn(folder).write("mockvia.yaml", "name: shop\n");
  const { call, read, refusal } = await openMcp(folder);
  const { matchers: _matchers, ...bare } = signIn;
  const mock = "sign-in";
  await call("create_mock", bare);
  expect((await read("list_mocks")).presets).toEqual({});
  expect(await refusal("delete_matcher", { mock, matcher: "x" })).toContain(
    "ที่มีคือ -",
  );
  expect(
    await refusal("delete_response", { mock, response: "wrong" }),
  ).toContain("default");
  await call("delete_response", { mock, response: "ok" });
  expect(await refusal("delete_preset", { name: "x" })).toContain("x");
  await call("save_preset", { name: "x", overrides: { [mock]: "wrong" } });
  await call("save_matcher", {
    mock,
    matcher: { id: "first", query: { a: "1" }, response: "wrong" },
  });
  expect((await read("get_mock", { mock })).mock.matchers).toHaveLength(1);
});

it("creates a GraphQL mock and changes which operation it answers", async () => {
  const folder = await shopCopy();
  const { call, read } = await openMcp(folder);
  const made = await call("create_mock", {
    id: "get-user",
    method: "POST",
    url: "/graphql",
    graphql: { type: "query", operation: "GetUser" },
    default: "ok",
    responses: { ok: { body: { data: { user: { id: "1" } } } } },
  });
  expect(made).toContain("+schemaVersion: 2");
  const changed = await call("update_mock", {
    mock: "get-user",
    graphql: { field: "user" },
  });
  expect(changed).toContain("+  field: user");
  expect(await read("list_mocks", {})).toMatchObject({
    mocks: expect.arrayContaining([
      expect.objectContaining({ id: "get-user", graphql: { field: "user" } }),
    ]),
  });
});

it("makes, checks and shows a WebSocket mock", async () => {
  const { call, read, refusal } = await openMcp(await shopCopy());
  const made = await call("create_mock", {
    id: "parcel-status",
    method: "GET",
    url: "/ws/orders/:id",
    websocket: { connect: "pending" },
    responses: {
      pending: { messages: [{ body: { status: "pending" } }] },
      pong: { messages: [{ body: "pong" }, { close: {} }] },
    },
    matchers: [{ id: "ping", body: { regex: "ping" }, response: "pong" }],
  });
  expect(made).toContain("+schemaVersion: 2");
  expect(await read("list_mocks", {})).toMatchObject({
    mocks: expect.arrayContaining([
      expect.objectContaining({
        id: "parcel-status",
        websocket: { connect: "pending" },
        responses: [
          { id: "pending", messages: 1 },
          { id: "pong", messages: 2 },
        ],
      }),
    ]),
  });
  const request = { method: "GET", url: "/ws/orders/1", websocket: "message" };
  expect(
    await read("match_request", { ...request, body: "ping" }),
  ).toMatchObject({ matcher: "ping", response: "pong" });
  const gone = { mock: "parcel-status", response: "pending" };
  expect(await refusal("delete_response", gone)).toContain("websocket.connect");
  await call("update_mock", { mock: "parcel-status", websocket: {} });
  await call("delete_response", gone);
});
