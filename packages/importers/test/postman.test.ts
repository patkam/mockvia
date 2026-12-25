import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readImport } from "../src/index.js";
import { importOf } from "./files.js";

const schema =
  "https://schema.getpostman.com/json/collection/v2.1.0/collection.json";
const collection = (item: unknown[], variable: unknown[] = []) => ({
  info: { name: "Shop", schema },
  item,
  variable,
});
const base = { key: "base", value: "https://shop.example.com/api" };
const json = [{ key: "Content-Type", value: "application/json" }];

const login = {
  name: "Login",
  request: {
    method: "POST",
    header: json,
    url: { raw: "{{base}}/login" },
    body: { mode: "raw", raw: '{"user":"ann"}' },
  },
  response: [
    {
      name: "Logged in",
      code: 200,
      header: json,
      body: '{"token":"s3cret","name":"Ann"}',
      originalRequest: {
        method: "POST",
        header: json,
        url: { raw: "{{base}}/login" },
        body: { mode: "raw", raw: '{"user":"ann"}' },
      },
    },
    {
      name: "Wrong user",
      code: 401,
      _postman_previewlanguage: "json",
      body: '{"error":"no"}',
      originalRequest: {
        method: "POST",
        header: json,
        url: { raw: "{{base}}/login" },
        body: { mode: "raw", raw: '{"user":"bob"}' },
      },
    },
  ],
};

describe("a Postman collection", () => {
  it("gives every saved example in every folder as a response", async () => {
    const read = await importOf(
      collection(
        [
          { name: "Auth", item: [{ name: "Inner", item: [login] }] },
          {
            name: "One order",
            request: {
              method: "GET",
              url: {
                raw: "{{base}}/orders/:id?full=1",
                query: [{ key: "full", value: "1" }],
              },
            },
            response: [{ name: "คำสั่งซื้อ", code: 200, body: "plain" }],
          },
          { name: "Empty", request: "{{base}}/empty" },
        ],
        [base],
      ),
    );
    expect(read).toMatchObject({
      kind: "postman",
      title: "Shop",
      basePath: "/api",
      problems: [],
    });
    const [first, order, empty] = read.mocks;
    expect(first?.mock).toMatchObject({
      method: "POST",
      url: "/api/login",
      default: "logged-in",
      responses: {
        "logged-in": { status: 200, body: { token: "***", name: "Ann" } },
        "wrong-user": { status: 401, body: { error: "no" } },
      },
    });
    expect(first?.mock.matchers).toMatchObject([
      { body: { fields: { user: "ann" } }, response: "logged-in" },
      { body: { fields: { user: "bob" } }, response: "wrong-user" },
    ]);
    expect(first?.notes).toEqual([expect.stringContaining("token")]);
    expect(order?.mock).toMatchObject({
      url: "/api/orders/:id",
      responses: { ok: { label: { th: "คำสั่งซื้อ" }, body: "plain" } },
    });
    expect(empty?.mock.responses).toEqual({ ok: { status: 200 } });
    expect(empty?.notes).toHaveLength(1);
  });

  it("joins requests to one endpoint and tells what it cannot import", async () => {
    const get = (name: string, url: unknown, more = {}) => ({
      name,
      request: { method: "GET", url },
      ...more,
    });
    const saved = (code: number) => ({
      response: [{ name: "", code, body: "[1]" }],
    });
    const read = await importOf(
      collection([
        get("A", "{{host}}/a/{{id}}/{{id}}", saved(200)),
        get("B", "{{host}}/a/:x/:y", saved(404)),
        get("Odd", "https://x.example.com/odd", saved(99)),
        get("Parts", {
          protocol: "https",
          host: ["x", "example", "com"],
          path: ["parts", "*"],
        }),
        get("None", ""),
        { name: "Copy", request: { method: "COPY", url: "/c" } },
      ]),
    );
    expect(read.mocks.map(({ mock }) => mock.url)).toEqual([
      "/a/:id/:id2",
      "/odd",
      "/parts/%2A",
    ]);
    expect(Object.values(read.mocks[0]?.mock.responses ?? {})).toMatchObject([
      { status: 200 },
      { status: 404 },
    ]);
    expect(read.mocks[1]?.notes).toHaveLength(2);
    expect(read.problems.map(({ place }) => place)).toEqual(["None", "Copy"]);
  });

  it("reads forms and a collection wrapped by the Postman API", async () => {
    const send = (user: string, code: number) => ({
      name: user,
      code,
      header: json,
      body: "{}",
      originalRequest: {
        method: "POST",
        url: "/form",
        body: {
          mode: "urlencoded",
          urlencoded: [{ key: "user", value: user }],
        },
      },
    });
    const read = await importOf({
      collection: collection([
        {
          name: "Form",
          request: { method: "POST", url: "/form" },
          response: [send("ann", 200), send("bob", 403)],
        },
      ]),
    });
    expect(read.mocks[0]?.mock.matchers).toHaveLength(2);
  });
});

it("imports the example collection", async () => {
  const example = fileURLToPath(
    new URL(
      "../../../examples/orders.postman_collection.json",
      import.meta.url,
    ),
  );
  const { mocks, problems } = await readImport(example, { mocks: [] });
  expect(problems).toEqual([]);
  expect(
    mocks.map(({ mock, notes }) => [
      Object.values(mock.responses).map(({ status }) => status),
      notes.length,
    ]),
  ).toEqual([
    [[200, 404], 0],
    [[200], 1],
  ]);
});
