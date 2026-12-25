import { expect, test } from "vitest";
import type { MockRequest } from "../src/index.js";
import { engineOf, get, post } from "./project.js";

const reply = (response: string, request: MockRequest, url = "/m/:id") =>
  engineOf([
    `id: m\nmethod: ANY\nurl: ${url}\ndefault: ok\nresponses:\n  ok: ${response}\n`,
  ]).handle(request);

const header = (headers: [string, string | string[]][], wanted: string) =>
  headers.find(([name]) => name === wanted)?.[1];

test.each([
  ["{ body: { a: 1 } }", '{"a":1}', "application/json; charset=utf-8"],
  ["{ body: [1, null] }", "[1,null]", "application/json; charset=utf-8"],
  ["{ body: hello }", "hello", "text/plain; charset=utf-8"],
  [
    "{ body: <b>x</b>, headers: { content-type: text/html } }",
    "<b>x</b>",
    undefined,
  ],
  ["{ status: 201 }", undefined, undefined],
  ["{ status: 204, body: x }", undefined, undefined],
])("the response %s", (response, body, type) => {
  const result = reply(response, get("/m/1"));
  expect(result.body).toBe(body);
  expect(header(result.headers, "Content-Type")).toBe(type);
});

test("a mock without matchers answers its default", () => {
  const result = reply("{ status: 202, delayMs: 5 }", get("/m/1"));
  expect(result).toMatchObject({
    status: 202,
    delayMs: 5,
    match: { outcome: "default", mock: "m", response: "ok" },
  });
});

test("without a default the 404 lists the matchers that were tried", () => {
  const engine = engineOf([
    `id: m
method: GET
url: /m
responses: { ok: {} }
matchers:
  - { id: one, query: { a: 1 }, response: ok }
  - { id: two, query: { a: 2 }, response: ok }
`,
  ]);
  const { status, body, match } = engine.handle(get("/m?a=3"));
  expect(status).toBe(404);
  expect(match.outcome).toBe("no-matcher");
  expect(JSON.parse(body ?? "")).toEqual({
    error: {
      code: "MATCHER_NOT_FOUND",
      message: expect.stringContaining('mock "m" ไม่มี matcher ที่ตรง'),
      mock: "m",
      matchers: [
        { id: "one", mismatches: [expect.objectContaining({ name: "a" })] },
        { id: "two", mismatches: [expect.objectContaining({ name: "a" })] },
      ],
    },
  });
});

test("removing a response of one mock leaves the same id of another", () => {
  const mock = (id: string, responses: string) =>
    `id: ${id}\nmethod: GET\nurl: /${id}\n${responses}`;
  const both = "default: ok\nresponses: { ok: { body: hi } }\n";
  const engine = engineOf([mock("a", "responses: {}\n"), mock("b", both)]);
  expect(engine.handle(get("/a")).status).toBe(404);
  expect(engine.handle(get("/b")).body).toBe("hi");
});

test.each<[string, MockRequest, unknown]>([
  [
    '{ body: { message: "สวัสดี {{body.username}}" } }',
    post("/m/1", { username: "user" }),
    { message: "สวัสดี user" },
  ],
  [
    '{ body: { all: "{{body}}", first: "{{body.items[0].id}}", on: "{{body.on}}" } }',
    post("/m/1", { items: [{ id: 7 }], on: true }),
    { all: { items: [{ id: 7 }], on: true }, first: 7, on: true },
  ],
  [
    '{ body: { id: "{{params.id}}", q: "{{query.a}}", many: "{{query.b}}" } }',
    get("/m/%E0%B8%81?a=1&b=1&b=2"),
    { id: "ก", q: 1, many: [1, 2] },
  ],
  [
    '{ body: ["{{headers.X-User}}", "x{{body.n}}", "\\\\{{raw}}"] }',
    { ...post("/m/1", { n: { a: null } }), headers: { "x-user": "me" } },
    ["me", 'x{"a":null}', "{{raw}}"],
  ],
  [
    '{ body: { page: "{{query.page | 1}}", name: "{{query.name | ไม่มี}}" } }',
    get("/m/1"),
    { page: 1, name: "ไม่มี" },
  ],
])("the template %s is filled from the request", (response, request, body) => {
  expect(JSON.parse(reply(response, request).body ?? "")).toEqual(body);
});

test.each([
  ["123", 123],
  ["-1.5", -1.5],
  ["007", "007"],
  ["1e3", "1e3"],
  ["12345678901234567890", "12345678901234567890"],
  ["Infinity", "Infinity"],
])("the path param %s answers %j", (id, expected) => {
  const { body } = reply('{ body: { id: "{{params.id}}" } }', get(`/m/${id}`));
  expect(JSON.parse(body ?? "")).toEqual({ id: expected });
});

test("a JSON text body takes templates outside quotes", () => {
  const { body } = reply(
    "{ headers: { Content-Type: application/json }, body: '{\"id\": {{params.id}}}' }",
    get("/m/7"),
  );
  expect(body).toBe('{"id": 7}');
});

test("values with quotes and new lines keep the JSON valid", () => {
  const nasty = 'a"b\\c\nd';
  const request = post("/m/1", { name: nasty });
  const structured = reply('{ body: { hi: "x {{body.name}}" } }', request);
  expect(JSON.parse(structured.body ?? "")).toEqual({ hi: `x ${nasty}` });
  const text = reply(
    `{ headers: { content-type: application/json }, body: '{"q\\"": "x {{body.name}}", "all": {{body}}, "none": {{body.x}}}' }`,
    request,
  );
  expect(JSON.parse(text.body ?? "")).toEqual({
    'q"': `x ${nasty}`,
    all: { name: nasty },
    none: "",
  });
});

test("a template without a value is blank and gives a warning", () => {
  const { body, warnings } = reply(
    '{ body: { a: "{{query.a}}", b: "x{{params.nope}}", c: "{{body.c | 1}}" } }',
    { method: "POST", url: "/m/1", body: "not json" },
  );
  expect(JSON.parse(body ?? "")).toEqual({ a: "", b: "x", c: 1 });
  expect(warnings).toEqual([
    "template {{query.a}} ไม่มีค่า",
    "template {{params.nope}} ไม่มีค่า",
    "template {{body.c | 1}} ไม่มีค่า",
  ]);
});

test("a text body can be repeated as it is", () => {
  const request = { method: "POST", url: "/m/1", body: "raw text" };
  expect(reply('{ body: "{{body}}" }', request).body).toBe("raw text");
});

test("now is one time per response and every uuid is new", () => {
  const { body } = reply(
    '{ body: ["{{now}}", "{{now}}", "{{uuid}}", "{{uuid}}"] }',
    get("/m/1"),
  );
  const [first, second, one, two] = JSON.parse(body ?? "");
  expect(new Date(first).toISOString()).toBe(first);
  expect(second).toBe(first);
  expect(one).toMatch(/^[0-9a-f-]{36}$/);
  expect(two).not.toBe(one);
});

test("headers take templates but never a new line or Thai letters", () => {
  const { headers, warnings } = reply(
    '{ headers: { X-Name: "n={{body.name}}", X-List: [a, "{{params.id}}"], Content-Length: "5" } }',
    post("/m/1", { name: "ก\r\nSet-Cookie: x" }),
  );
  expect(headers).toEqual([
    ["X-Name", "n=%E0%B8%81%0D%0ASet-Cookie: x"],
    ["X-List", ["a", "1"]],
  ]);
  expect(warnings).toEqual([expect.stringContaining("header X-Name")]);
});
