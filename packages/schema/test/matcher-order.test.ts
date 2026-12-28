import { expect, test } from "vitest";
import { type Matcher, parseMock, shadowedMatchers } from "../src/index.js";

type Conditions = Omit<Matcher, "id" | "response">;

const shadowed = (first: Conditions, second: Conditions) =>
  shadowedMatchers([
    { id: "first", response: "ok", ...first },
    { id: "second", response: "ok", ...second },
  ]).length > 0;

test.each<[string, Conditions, Conditions]>([
  [
    "fewer params",
    { query: { name: "xxx" } },
    { query: { name: "xxx", age: "18" } },
  ],
  ["18 and '18'", { query: { age: 18 } }, { query: { age: "18" } }],
  [
    "a regex that covers the value",
    { query: { name: { regex: "x+" } } },
    { query: { name: "xxx" } },
  ],
  [
    "the same regex without case",
    { query: { name: { regex: "x+", ignoreCase: true } } },
    { query: { name: { regex: "x+" } } },
  ],
  [
    "a param with any value",
    { query: { name: { exists: true } } },
    { query: { name: { regex: "x" } } },
  ],
  [
    "the same missing param",
    { query: { name: { exists: false } } },
    { query: { name: { exists: false } } },
  ],
  [
    "a header in another case",
    { headers: { "X-User": "a" } },
    { headers: { "x-user": "a" } },
  ],
  [
    "a part of the body",
    { body: { fields: { type: "vip" } } },
    { query: { a: 1 }, body: { fields: { type: "vip", age: 1 } } },
  ],
  [
    "the same body regex",
    { body: { regex: "a.*" } },
    { body: { regex: "a.*" }, query: { a: 1 } },
  ],
  [
    "the same exact query",
    { query: { a: 1, b: { exists: true } }, exactQuery: true },
    { query: { a: 1, b: 2 }, exactQuery: true },
  ],
  [
    "one choice of a group",
    {
      query: { name: "xxx" },
      groups: [
        {
          any: [
            { body: "type", is: "vip" },
            { body: "type", is: "gold" },
          ],
        },
      ],
    },
    { query: { name: "xxx" }, body: { fields: { type: "gold" } } },
  ],
  [
    "a group with more choices",
    { body: { fields: { type: { regex: "vip|gold" } } } },
    {
      groups: [
        {
          any: [
            { body: "type", is: "vip" },
            {
              all: [
                { body: "type", is: "gold" },
                { query: "a", is: 1 },
              ],
            },
          ],
        },
      ],
    },
  ],
  [
    "a group whose rows are all needed",
    { groups: [{ all: [{ query: "a", is: 1 }] }] },
    { query: { a: 1, b: 2 } },
  ],
  [
    "the same refused value",
    { query: { a: { not: { regex: "x" } } } },
    { query: { a: { not: { regex: "x", ignoreCase: true } } } },
  ],
  [
    "a refused value before an absent one",
    { query: { a: { not: "x" } } },
    { query: { a: { exists: false } } },
  ],
  [
    "the same state",
    { state: { empty: true } },
    { state: { empty: true }, query: { a: 1 } },
  ],
])("a wider matcher hides a later one: %s", (_name, first, second) => {
  expect(shadowed(first, second)).toBe(true);
});

test.each<[string, Conditions, Conditions]>([
  [
    "more params",
    { query: { name: "xxx", age: "18" } },
    { query: { name: "xxx" } },
  ],
  ["another value", { query: { name: "x" } }, { query: { name: "y" } }],
  [
    "a value before a regex",
    { query: { name: "x" } },
    { query: { name: { regex: "x+" } } },
  ],
  [
    "a regex with case",
    { query: { name: { regex: "x" } } },
    { query: { name: { regex: "x", ignoreCase: true } } },
  ],
  [
    "a param that must be missing",
    { query: { name: { exists: true } } },
    { query: { name: { exists: false } } },
  ],
  [
    "fields before a regex",
    { body: { fields: { a: 1 } } },
    { body: { regex: "a" } },
  ],
  [
    "a regex before fields",
    { body: { regex: "a" } },
    { body: { fields: { a: 1 } } },
  ],
  [
    "a body before a query",
    { body: { fields: { a: 1 } } },
    { query: { a: 1 } },
  ],
  [
    "an exact query",
    { query: { a: 1 }, exactQuery: true },
    { query: { a: 1 } },
  ],
  [
    "an exact query with fewer params",
    { exactQuery: true },
    { query: { a: 1 }, exactQuery: true },
  ],
  [
    "another state",
    { state: { has: "{{params.id}}" } },
    { state: { missing: "{{params.id}}" } },
  ],
  [
    "one of two choices",
    { query: { a: 1 } },
    {
      groups: [
        {
          any: [
            { query: "a", is: 1 },
            { query: "b", is: 1 },
          ],
        },
      ],
    },
  ],
  [
    "a refused value",
    { query: { a: { not: "x" } } },
    { query: { a: { regex: "y" } } },
  ],
  ["a value", { query: { a: { exists: true } } }, { query: { a: { not: 1 } } }],
  ["another refused value", { query: { a: { not: 1 } } }, { query: { a: 2 } }],
  ["an unused matcher", {}, { query: { a: 1 } }],
])("a later matcher is still reachable after %s", (_name, first, second) => {
  expect(shadowed(first, second)).toBe(false);
});

test("the warning names both matchers and the line", () => {
  const { warnings } = parseMock(
    "m.yaml",
    `id: m
method: GET
url: /m
responses: { ok: {} }
matchers:
  - { id: wide, query: { name: xxx }, response: ok }
  - { id: narrow, query: { name: xxx, age: "18" }, response: ok }
  - { id: unwired, query: { name: xxx } }
  - { id: no-query, exactQuery: true, response: ok }
`,
  );
  expect(warnings.map(({ line, message }) => [line, message])).toEqual([
    [8, 'matcher "unwired" ยังไม่โยงไป response จึงไม่ถูกใช้ ให้ใส่ response'],
    [
      7,
      'matcher "narrow" ไม่มีทางถูกใช้ เพราะ "wide" ที่อยู่ก่อนกว้างกว่า ให้ย้ายขึ้นไปก่อน "wide"',
    ],
  ]);
});

test("a matcher with too many combinations is not reported", () => {
  const choice = (name: string) => ({
    any: Array.from({ length: 9 }, (_, is) => ({ query: name, is })),
  });
  const wide: Conditions = { query: { a: { exists: true } } };
  expect(shadowed(wide, { groups: [choice("a")] })).toBe(true);
  expect(shadowed(wide, { groups: [choice("a"), choice("b")] })).toBe(false);
  const nested = { any: [{ all: [choice("a"), choice("b")] }] } as never;
  expect(shadowed(wide, { groups: [nested] })).toBe(false);
});
