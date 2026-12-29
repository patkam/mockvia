import { expect, it } from "vitest";
import type { HarChoices } from "../src/index.js";
import { importOf } from "./files.js";

interface Sent {
  method?: string;
  url: string;
  sent?: unknown;
  form?: object;
  status?: number;
  type?: string;
  body?: unknown;
  headers?: Record<string, string>;
  requestHeaders?: Record<string, string>;
  content?: object;
  more?: object;
}

const pairs = (values: object) =>
  Object.entries(values).map(([name, value]) => ({ name, value }));

const entry = ({
  method = "GET",
  url,
  sent,
  form,
  status = 200,
  type = "application/json",
  body = {},
  headers = {},
  requestHeaders = {},
  content,
  more,
}: Sent) => ({
  request: {
    method,
    url: url.startsWith("/") ? `https://api.test${url}` : url,
    headers: pairs(requestHeaders),
    ...(sent !== undefined && {
      postData: { mimeType: "application/json", text: JSON.stringify(sent) },
    }),
    ...(form && {
      postData: {
        mimeType: "application/x-www-form-urlencoded",
        params: pairs(form),
      },
    }),
  },
  response: {
    status,
    headers: pairs({ ":status": "200", "content-type": type, ...headers }),
    content: content ?? {
      size: 10,
      mimeType: type,
      text: typeof body === "string" ? body : JSON.stringify(body),
    },
  },
  ...more,
});

const read = (sent: Sent[], har?: HarChoices) =>
  importOf(
    { log: { pages: [{ title: "Shop" }], entries: sent.map(entry) } },
    { har },
  );

const login = (sent: object, status: number, body: object): Sent => ({
  method: "POST",
  url: "/login",
  sent,
  status,
  body,
  headers: { "Set-Cookie": "sid=abc", "X-Shop": "1" },
  requestHeaders: { Authorization: "Bearer abc", Cookie: "sid=abc" },
});

it("tells a right and a wrong password apart", async () => {
  const preview = await read([
    login({ user: "ann", password: "1234", csrf_token: "t1" }, 200, {
      token: "s3cret",
    }),
    login({ user: "ann", password: "12345", csrf_token: "t2" }, 401, {
      error: "no",
    }),
  ]);
  expect(preview).toMatchObject({ kind: "har", title: "Shop", problems: [] });
  expect(preview.mocks).toHaveLength(1);
  const [{ mock, notes } = expect.fail()] = preview.mocks;
  expect(mock).toMatchObject({
    method: "POST",
    url: "/login",
    default: "ok",
    responses: {
      ok: { headers: { "X-Shop": "1" }, body: { token: "***" } },
      unauthorized: { status: 401, body: { error: "no" } },
    },
    matchers: [
      { body: { fields: { password: "1234" } }, response: "ok" },
      { body: { fields: { password: "12345" } }, response: "unauthorized" },
    ],
  });
  expect(JSON.stringify(mock)).not.toMatch(/abc|s3cret|cookie|t1|t2/i);
  expect(notes).toEqual([
    expect.stringContaining("token"),
    expect.stringContaining("password"),
  ]);
});

it("keeps no password when something else tells the answers apart", async () => {
  const { mocks } = await read([
    login({ user: "ann", password: "1234" }, 200, {}),
    login({ user: "bob", password: "12345" }, 401, {}),
  ]);
  expect(mocks[0]?.mock.matchers).toMatchObject([
    { body: { fields: { user: "ann" } } },
    { body: { fields: { user: "bob" } } },
  ]);
  expect(JSON.stringify(mocks)).not.toContain("1234");
});

it("does not match values that Probevia has masked", async () => {
  const { mocks } = await read([
    login({ user: "ann", password: "••••" }, 200, {}),
    login({ user: "ann", password: "••••" }, 401, {}),
    { url: "/me?of=••••", body: { id: 1 } },
    { url: "/me?of=bob", body: { id: 2 } },
  ]);
  const [signIn, me] = mocks;
  expect(Object.keys(signIn?.mock.responses ?? {})).toHaveLength(2);
  expect(signIn?.mock.matchers).toBeUndefined();
  expect(signIn?.notes).toEqual([expect.stringContaining("unauthorized")]);
  expect(me?.mock.matchers).toEqual([
    { id: "matcher-1", query: { of: "bob" }, response: "ok-2" },
  ]);
});

it("reads forms and keeps the latest of repeated requests", async () => {
  const { mocks } = await read([
    { method: "POST", url: "/f", form: { a: "1" }, body: { n: 1 } },
    { method: "POST", url: "/f", form: { a: "2" }, body: { n: 2 } },
    { url: "/list", body: [1] },
    { url: "/list", body: [1, 2] },
  ]);
  expect(mocks.map(({ mock }) => mock.matchers?.length)).toEqual([
    2,
    undefined,
  ]);
  expect(mocks[1]?.mock.responses).toEqual({
    ok: { status: 200, body: [1, 2] },
  });
});

it("leaves out page files and preflight requests", async () => {
  const kind = (_resourceType: string) => ({ more: { _resourceType } });
  const preview = await read([
    { url: "/", type: "text/html; charset=utf-8", body: "<p>" },
    { url: "/logo.png", type: "image/png" },
    { url: "/env.json", ...kind("script") },
    { url: "/part", type: "text/html", body: "<p>", ...kind("xhr") },
    {
      method: "OPTIONS",
      url: "/part",
      requestHeaders: { "Access-Control-Request-Method": "GET" },
    },
    { url: "data:application/json,1" },
    { url: "::" },
    { url: "/none", type: "x-unknown", body: "" },
  ]);
  expect(preview.mocks.map(({ mock }) => mock.url)).toEqual(["/part", "/none"]);
  expect(preview.har).toMatchObject({ pageFiles: 3 });
  expect(preview.problems).toEqual([]);
});

it("imports only the chosen hosts and paths", async () => {
  const sent: Sent[] = [
    { url: "https://stats.test/api/hit" },
    { url: "/api/orders" },
    { url: "/apis" },
    { url: "/health" },
  ];
  const urls = async (har?: HarChoices) =>
    (await read(sent, har)).mocks.map(({ mock }) => mock.url);
  expect((await read(sent)).har?.hosts).toEqual([
    { name: "api.test", count: 3, isChosen: true },
    { name: "stats.test", count: 1, isChosen: true },
  ]);
  expect(await urls({ hosts: ["stats.test"] })).toEqual(["/api/hit"]);
  expect(await urls({ hosts: ["api.test"], paths: ["/api/*"] })).toEqual([
    "/api/orders",
  ]);
  expect(await urls({ paths: ["/health", "/apis"] })).toHaveLength(2);
  expect(await urls({ paths: ["/"] })).toHaveLength(4);
});

it("joins paths that differ only by id when asked", async () => {
  const sent: Sent[] = [101, 102].map((id) => ({
    url: `/orders/${id}`,
    body: { id },
    status: id === 101 ? 404 : 200,
  }));
  const separate = await read(sent);
  expect(separate.mocks).toHaveLength(2);
  expect(separate.har?.mergeable).toEqual(["GET /orders/:id"]);
  const { mocks, har } = await read(sent, { mergesIds: true });
  expect(har).toMatchObject({
    mergesIds: true,
    mergeable: ["GET /orders/:id"],
  });
  expect(mocks).toMatchObject([
    { mock: { url: "/orders/:id", default: "ok" }, notes: [] },
  ]);
});

it("explains what it cannot import", async () => {
  const base64 = (bytes: number[]) => ({
    size: bytes.length,
    encoding: "base64",
    text: Buffer.from(bytes).toString("base64"),
  });
  const { mocks, problems } = await read([
    { url: "wss://api.test/live" },
    { method: "PROPFIND", url: "/dav" },
    { url: "/failed", status: 0 },
    { url: "/cached", status: 304 },
    { url: "/cached", body: [1] },
    { url: "/early", status: 103 },
    { url: "/file", type: "application/pdf", content: base64([255, 254]) },
    { url: "/huge", type: "text/plain", body: "x".repeat(2 ** 21 + 1) },
    { url: "/text", content: base64([123, 125]) },
    { url: "/lost", content: { size: 5 } },
    { url: "/unread", content: { size: -1 } },
    { url: "/moved", status: 302, content: { size: -1 } },
    { url: "/empty", status: 204, content: { size: -1 } },
  ]);
  expect(mocks.map(({ mock, notes }) => [mock.url, notes.length])).toEqual([
    ["/cached", 0],
    ["/text", 0],
    ["/lost", 1],
    ["/unread", 1],
    ["/moved", 0],
    ["/empty", 0],
  ]);
  expect(problems.map(({ place }) => place)).toEqual([
    "GET /live",
    "PROPFIND /dav",
    "GET /failed",
    "GET /early",
    "GET /file",
    "GET /huge",
  ]);
});
