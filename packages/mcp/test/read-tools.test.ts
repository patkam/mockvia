import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { fileIn, openMcp, serve, shopCopy } from "./open-mcp.js";

const login = {
  method: "POST",
  url: "/login",
  body: { username: "user", password: "12345" },
};

it("lists the mocks from the files when no mock server runs", async () => {
  const folder = await shopCopy();
  await mkdir(join(folder, "resources"));
  await fileIn(folder).write("resources/db.json", '{ "posts": [{ "id": 1 }] }');
  const { read, refusal } = await openMcp(folder);
  const list = await read("list_mocks");
  expect(list).toMatchObject({ project: "shop-demo", stores: ["cart"] });
  expect(list.mockServer).toContain("mockvia serve");
  const post = list.mocks.find(({ id }: { id: string }) => id === "post-login");
  expect(post.wires).toContainEqual({
    matcher: "right-password",
    response: "ok-200",
  });
  const made = list.mocks.find(
    ({ fromResource }: { fromResource?: string }) => fromResource === "db",
  );
  expect(await read("get_mock", { mock: made.id })).toMatchObject({
    fromResource: "db",
  });
  expect(await read("get_mock", { mock: "post-login" })).toMatchObject({
    file: "routes/post-login.yaml",
    mock: { url: "/login" },
  });
  expect(await refusal("get_mock", { mock: "post-logn" })).toContain(
    "post-login",
  );
  expect(await refusal("read_log")).toContain("mockvia serve");
});

it("tells which response a request gets and why, from the files", async () => {
  const { read } = await openMcp(await shopCopy());
  const answer = await read("match_request", login);
  expect(answer).toMatchObject({
    mock: "post-login",
    notMatched: [{ matcher: "right-password", why: [expect.any(String)] }],
  });
  expect(answer.checkedWith).toContain("ไฟล์");
  expect(
    await read("match_request", { method: "GET", url: "/none", body: "x" }),
  ).toMatchObject({ outcome: "no-mock" });
  expect(
    await read("match_request", {
      ...login,
      body: "username=user&password=1234",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }),
  ).toMatchObject({ matcher: "right-password" });
});

it("reads the log, coverage and state of the mock server", async () => {
  const folder = await shopCopy();
  const { url, control } = await serve(folder);
  const { read, refusal } = await openMcp(folder, { control });
  const send = (path: string, body: unknown, session?: string) =>
    fetch(`${url}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session !== undefined && { "X-Mockvia-Session": session }),
      },
      body: JSON.stringify(body),
    });
  await send("/login", login.body);
  await send("/cart", { id: "z", note: "x".repeat(2000) }, "one");
  const log = await read("read_log");
  expect(log).toMatchObject({
    lastId: 2,
    entries: [
      { id: 1, mock: "post-login" },
      { id: 2, session: "one" },
    ],
  });
  expect(log.entries[1].body.length).toBeLessThan(1100);
  expect((await read("read_log", { id: 2 })).body.text).toHaveLength(2020);
  expect((await read("read_log", { limit: 1 })).entries).toHaveLength(1);
  expect((await read("read_log", { mock: "post-login" })).found).toBe(1);
  expect((await read("read_log", { session: "one" })).found).toBe(1);
  expect(await refusal("read_log", { id: 9 })).toContain("9");
  const { mocks } = await read("get_coverage");
  expect(
    mocks.find(({ mock }: { mock: string }) => mock === "post-login").wires,
  ).toContainEqual(expect.objectContaining({ count: 1 }));
  const itemsOf = async (session?: string) =>
    (await read("read_state", { store: "cart", session })).items.map(
      ({ id }: { id: string }) => id,
    );
  expect(await itemsOf("one")).toContain("z");
  expect(await itemsOf()).not.toContain("z");
});

it("compares mocks with OpenAPI and reads the last result", async () => {
  const folder = await shopCopy();
  const { call, read, refusal } = await openMcp(folder);
  expect(await call("read_drift")).toContain("check_drift");
  const checked = await read("check_drift", { against: "openapi" });
  expect(checked).toMatchObject({ changed: [] });
  expect(await read("read_drift")).toEqual(checked);
  await call("save_response", {
    mock: "post-login",
    id: "ok-200",
    response: { status: 200, body: { other: 1 } },
  });
  const { changed } = await read("check_drift", {
    against: "openapi",
    mock: "post-login",
  });
  expect(changed).toMatchObject([
    { response: "ok-200", changes: expect.any(Array) },
  ]);
  expect(
    await refusal("check_drift", { against: "openapi", mock: "nope" }),
  ).toContain('ไม่มี mock "nope"');
});
