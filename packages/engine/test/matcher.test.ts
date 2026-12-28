import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { engineOf, get, post } from "./project.js";

const usersSearch = await readFile(
  new URL(
    "../../../examples/shop-demo/routes/users-search.yaml",
    import.meta.url,
  ),
  "utf8",
);

const login = `
id: post-login
method: POST
url: /login
responses:
  ok-200: { body: { token: abc } }
  unauthorized-401: { status: 401, body: { message: รหัสผ่านผิด } }
matchers:
  - id: right
    body: { fields: { username: user, password: "1234" } }
    response: ok-200
  - id: wrong
    body: { fields: { username: user, password: 12345 } }
    response: unauthorized-401
`;

function matcher(conditions: string) {
  return engineOf([
    `id: m
method: ANY
url: /m
default: other
responses: { ok: {}, other: {} }
matchers: [{ id: one, response: ok, ${conditions} }]
`,
  ]);
}

test.each([
  ["?name=xxx", { type: "vip" }, "name-and-vip", "vip"],
  ["?name=xxx&age=18", {}, "name-and-age", "a"],
  ["?name=xxx", {}, "name-only", "a"],
  ["?name=xxx&age=20", {}, "name-only", "a"],
  ["", { name: "xxx" }, "body-xxx", "b"],
  ["", { name: "yyy" }, "body-y", "c"],
  ["", { name: "zzz" }, undefined, "not-found"],
  ["", { type: "vip" }, undefined, "not-found"],
])("the SRS example answers %s %j", (query, body, id, response) => {
  const result = engineOf([usersSearch]).match(
    post(`/users/search${query}`, body),
  );
  expect([result.matcher, result.response]).toEqual([id, response]);
  expect(result.outcome).toBe(id ? "matcher" : "default");
});

test.each([
  ["1234", 200],
  ["12345", 401],
  ["other", 404],
])("login with the password %s answers %i", (password, status) => {
  const reply = engineOf([login]).handle(
    post("/login", { username: "user", password }),
  );
  expect(reply.status).toBe(status);
});

test.each([
  ["query: { a: 18 }", "?a=18"],
  ["query: { a: x }", "?a=y&a=x"],
  ['query: { a: { regex: "x+" } }', "?a=xx"],
  ['query: { a: { regex: "X", ignoreCase: true } }', "?a=x"],
  ["query: { a: { exists: true } }", "?a="],
  ["query: { a: { exists: false } }", "?b=1"],
  ["query: { a: 1 }, exactQuery: true", "?a=1"],
  ["exactQuery: true", ""],
])("%s accepts the query %s", (conditions, query) => {
  expect(matcher(conditions).match(get(`/m${query}`)).matcher).toBe("one");
});

test.each([
  ["query: { a: 18 }", "", "a", "ไม่มีใน request"],
  ["query: { a: 18 }", "?a=19", "a", 'ต้องเป็น "18" แต่ได้ "19"'],
  ['query: { a: { regex: "x" } }', "?a=xx", "a", '"xx" ไม่ตรงกับ regex x'],
  ["query: { a: { exists: true } }", "", "a", "ไม่มีใน request"],
  ["query: { a: { exists: false } }", "?a=1", "a", 'ต้องไม่มี แต่ request ส่ง "1"'],
  ["exactQuery: true", "?a=1&b=2", undefined, "มี param อื่น: a, b"],
])("%s explains why %s does not match", (conditions, query, name, message) => {
  const { tried } = matcher(conditions).match(get(`/m${query}`));
  expect(tried).toEqual([
    {
      id: "one",
      matched: false,
      mismatches: [{ part: "query", ...(name && { name }), message }],
      conditions: [expect.objectContaining({ matched: false, message })],
    },
  ]);
});

test.each<[string, unknown]>([
  [
    "fields: { username: user }",
    { username: "user", password: "1234", remember: true },
  ],
  [
    'fields: { age: "18", on: "true", none: null }',
    { age: 18, on: true, none: null },
  ],
  [
    "fields: { user.address.city: x }",
    { user: { address: { city: "x", zip: 1 } } },
  ],
  ['fields: { "items[0].id": 1 }', { items: [{ id: 1 }, { id: 2 }] }],
  ['fields: { "items[*].id": 2 }', { items: [{ id: 1 }, { id: 2 }] }],
  ['fields: { "[0].id": 1 }', [{ id: 1 }]],
  ["fields: { list: { exists: true } }", { list: [] }],
  ["fields: { a: { exists: false } }", { b: 1 }],
  ['regex: ".*needle.*"', { a: "x\nneedle" }],
])("body { %s } accepts %j", (condition, body) => {
  expect(
    matcher(`body: { ${condition} }`).match(post("/m", body)).matcher,
  ).toBe("one");
});

test.each<[string, unknown, string]>([
  ["fields: { a: 1 }", {}, "ไม่มีใน request"],
  ["fields: { constructor: { exists: true } }", {}, "ไม่มีใน request"],
  ["fields: { a: 1 }", { a: { b: 1 } }, 'ต้องเป็น "1" แต่ได้ "{\\"b\\":1}"'],
  ['fields: { "a[1]": 1 }', { a: [1] }, "ไม่มีใน request"],
  ["fields: { a: 1 }", { a: "x".repeat(200) }, `"${"x".repeat(80)}…"`],
])("body { %s } rejects %j", (condition, body, message) => {
  const { tried } = matcher(`body: { ${condition} }`).match(post("/m", body));
  expect(tried[0]?.mismatches).toEqual([
    expect.objectContaining({
      part: "body",
      message: expect.stringContaining(message.replaceAll("\\", "")),
    }),
  ]);
});

test("a form body is matched by field, with any of its repeated values", () => {
  const engine = matcher("body: { fields: { name: สมชาย, tag: b } }");
  const form = (body: string) => ({
    method: "POST",
    url: "/m",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const name = encodeURIComponent("สมชาย");
  expect(engine.match(form(`name=${name}&tag=a&tag=b`)).matcher).toBe("one");
  expect(engine.match(form(`name=${name}&tag=a`)).matcher).toBeUndefined();
});

test("a body that is not JSON works only with a regex", () => {
  const text = { method: "POST", url: "/m", body: "<order id='7'/>" };
  expect(matcher('body: { regex: "<order.*>" }').match(text).matcher).toBe(
    "one",
  );
  expect(
    matcher("body: { fields: { id: 7, no: 1 } }").match(text).tried[0]
      ?.mismatches,
  ).toEqual([{ part: "body", message: "body ไม่ใช่ JSON หรือ form" }]);
  expect(
    matcher('body: { regex: ".*" }').match({ method: "POST", url: "/m" })
      .matcher,
  ).toBe("one");
});

test("a body over the limit is not compared", () => {
  const conditions = [
    'body: { regex: ".*" }',
    "body: { fields: { a: { exists: false } } }",
  ];
  for (const condition of conditions) {
    const engine = matcher(condition);
    const body = { a: "x".repeat(1024 * 1024) };
    expect(engine.match(post("/m", body)).tried[0]?.mismatches).toEqual([
      { part: "body", message: expect.stringContaining("matchBodyBytes") },
    ]);
  }
});

test("headers ignore the case of names, and secrets are not repeated", () => {
  const engine = matcher("headers: { X-User: a, authorization: Bearer good }");
  const headers = (user: string, token: string) => ({
    ...get("/m"),
    headers: { "x-USER": user, Authorization: `Bearer ${token}` },
  });
  expect(engine.match(headers("a", "good")).matcher).toBe("one");
  const { tried } = engine.match(headers("b", "secret-token"));
  expect(tried[0]?.mismatches).toEqual([
    { part: "headers", name: "X-User", message: 'ต้องเป็น "a" แต่ได้ "b"' },
    { part: "headers", name: "authorization", message: "ค่าไม่ตรง" },
  ]);
  const other = [
    'headers: { cookie: { regex: "x" } }',
    "headers: { cookie: { exists: false } }",
  ];
  for (const conditions of other) {
    const result = matcher(conditions).match({
      ...get("/m"),
      headers: { cookie: ["secret-token", "b"] },
    });
    expect(result.matcher).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("secret-token");
  }
});

test("query and body must both match, and the reason names the part", () => {
  const engine = matcher(
    "query: { name: xxx }, body: { fields: { type: vip } }",
  );
  const parts = (url: string, body: unknown) =>
    engine
      .match(post(url, body))
      .tried[0]?.mismatches.map(({ part, name }) => `${part} ${name}`);
  expect(parts("/m?name=xxx", { type: "vip" })).toEqual([]);
  expect(parts("/m?name=xxx", { type: "x" })).toEqual(["body type"]);
  expect(parts("/m", { type: "vip" })).toEqual(["query name"]);
  expect(parts("/m", {})).toEqual(["query name", "body type"]);
});

test("matchers that are not wired or have no conditions are skipped", () => {
  const engine = engineOf([
    `id: m
method: GET
url: /m
responses: { ok: {} }
matchers:
  - { id: unwired, query: { a: 1 } }
  - { id: blank, response: ok }
`,
  ]);
  expect(engine.match(get("/m?a=1"))).toMatchObject({
    outcome: "no-matcher",
    tried: [],
  });
});

test("a regex that backtracks badly elsewhere takes time in line with the body", () => {
  const engine = matcher('body: { regex: "(a+)+$" }');
  const fastest = (length: number) => {
    const body = `${"a".repeat(length)}!`;
    const request = { method: "POST", url: "/m", body };
    const times = Array.from({ length: 6 }, () => {
      const started = performance.now();
      expect(engine.match(request).matcher).toBeUndefined();
      return performance.now() - started;
    });
    return Math.min(...times);
  };
  fastest(10_000);
  expect(fastest(80_000) / fastest(10_000)).toBeLessThan(30);
});

const nameAndType =
  "query: { name: xxx }, groups: [{ any: [{ body: type, is: vip }, { body: type, is: gold }] }]";

test.each([
  ["?name=xxx", "vip", "one"],
  ["?name=xxx", "gold", "one"],
  ["?name=xxx", "normal", undefined],
  ["?name=yyy", "vip", undefined],
])("name = xxx and (type = vip or gold): %s %s", (query, type, id) => {
  const result = matcher(nameAndType).match(post(`/m${query}`, { type }));
  expect(result.matcher).toBe(id);
});

test("the result tells each group and each row apart", () => {
  const engine = matcher(
    `query: { name: xxx }, groups: [{ any: [
      { body: type, is: vip },
      { all: [{ body: type, is: gold }, { query: age, is: { regex: "[2-9]." } }] }
    ] }]`,
  );
  const { tried } = engine.match(post("/m?name=xxx&age=18", { type: "gold" }));
  const age = '"18" ไม่ตรงกับ regex [2-9].';
  const vip = 'ต้องเป็น "vip" แต่ได้ "gold"';
  expect(tried).toEqual([
    {
      id: "one",
      matched: false,
      mismatches: [
        { part: "body", name: "type", message: vip },
        { part: "query", name: "age", message: age },
      ],
      conditions: [
        { matched: true, part: "query", name: "name", is: "xxx" },
        {
          matched: false,
          match: "any",
          conditions: [
            {
              matched: false,
              part: "body",
              name: "type",
              is: "vip",
              message: vip,
            },
            {
              matched: false,
              match: "all",
              conditions: [
                { matched: true, part: "body", name: "type", is: "gold" },
                {
                  matched: false,
                  part: "query",
                  name: "age",
                  is: { regex: "[2-9]." },
                  message: age,
                },
              ],
            },
          ],
        },
      ],
    },
  ]);
  const matched = engine.match(post("/m?name=xxx&age=20", { type: "gold" }));
  expect(matched.tried[0]?.mismatches).toEqual([]);
});

test.each<[string, string, unknown, string | undefined]>([
  ["body: { fields: { role: { not: admin } } }", "", { role: "qa" }, "one"],
  [
    "body: { fields: { role: { not: admin } } }",
    "",
    { role: "admin" },
    undefined,
  ],
  ["body: { fields: { role: { not: admin } } }", "", {}, "one"],
  ["query: { a: { not: { regex: 'x+' } } }", "?a=y", {}, "one"],
  ["query: { a: { not: { regex: 'x+' } } }", "?a=xx", {}, undefined],
  ["query: { a: { not: 1 } }", "?a=2&a=1", {}, undefined],
  ["headers: { X-A: { not: 1 } }", "", {}, "one"],
  [
    "groups: [{ all: [{ text: { not: { regex: '.*secret.*' } } }] }]",
    "",
    { a: "secret" },
    undefined,
  ],
  [
    "groups: [{ any: [{ text: { regex: '.*x.*' } }, { header: X-A, is: 1 }] }]",
    "",
    { a: "x" },
    "one",
  ],
])("%s with %s %j", (conditions, query, body, id) => {
  const result = matcher(conditions).match(post(`/m${query}`, body));
  expect(result.matcher).toBe(id);
});

test("not explains itself, and keeps a secret header hidden", () => {
  const reasons = (conditions: string, query = "") =>
    matcher(conditions)
      .match({
        ...get(`/m${query}`),
        headers: { cookie: "secret-token" },
      })
      .tried[0]?.mismatches.map(({ message }) => message);
  expect(reasons("query: { a: { not: 1 } }", "?a=1")).toEqual([
    'ต้องไม่เป็น "1" แต่ได้ "1"',
  ]);
  expect(reasons("query: { a: { not: { regex: 'x+' } } }", "?a=xx")).toEqual([
    'ต้องไม่ตรงกับ regex x+ แต่ได้ "xx"',
  ]);
  const secret = "headers: { cookie: { not: secret-token } }";
  expect(reasons(secret)).toEqual(["เป็นค่าที่ห้ามไว้"]);
  const { tried } = matcher(secret).match(get("/m"));
  expect(JSON.stringify(tried)).not.toContain("secret-token");
});

test("a body that cannot be compared never satisfies not", () => {
  const engine = matcher(
    "body: { fields: { a: { not: 1 } } }, groups: [{ any: [{ body: b, is: 1 }] }]",
  );
  const text = { method: "POST", url: "/m", body: "plain" };
  expect(engine.match(text).tried[0]?.mismatches).toEqual([
    { part: "body", message: "body ไม่ใช่ JSON หรือ form" },
  ]);
});

test("params named in a group are not extra params", () => {
  const engine = matcher(
    "exactQuery: true, groups: [{ any: [{ query: a, is: 1 }, { query: b, is: 1 }] }]",
  );
  expect(engine.match(get("/m?a=1")).matcher).toBe("one");
  expect(engine.match(get("/m?a=1&c=1")).matcher).toBeUndefined();
});

test("rows that are off do not count, and a group without rows is ignored", () => {
  const off = "{ query: a, is: 1, off: true }";
  const engine = matcher(
    `groups: [{ any: [${off}, { query: b, is: 1 }] }, { all: [${off}] }]`,
  );
  expect(engine.match(get("/m?b=1")).matcher).toBe("one");
  expect(engine.match(get("/m?a=1")).matcher).toBeUndefined();
  const allOff = matcher(`groups: [{ any: [${off}] }]`);
  expect(allOff.match(get("/m")).tried).toEqual([]);
});
