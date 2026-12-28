import { expect, test } from "vitest";
import {
  exampleOf,
  hasConditions,
  type Matcher,
  type MockFile,
  type MockviaError,
  parseMock,
  withVersion,
} from "../src/index.js";

const mock = (matcher: string, top = "") => `id: m
method: GET
url: /m
${top}responses: { ok: {} }
matchers:
  - id: one
    response: ok
    ${matcher}
`;

function problems(matcher: string): string[] {
  try {
    parseMock("m.yaml", mock(matcher));
    return [];
  } catch (error) {
    return (error as MockviaError).diagnostics.map(({ message }) => message);
  }
}

test("groups can hold every kind of condition, two levels deep", () => {
  const groups = `groups:
      - any:
          - { query: a, is: 1, note: the first }
          - { header: X-A, is: { not: x }, off: true }
          - all:
              - { body: "items[*].id", is: { regex: "x+" } }
              - { text: { not: { regex: ".*z.*" } } }
      - all: [{ body: a.b, is: null }]`;
  expect(problems(groups)).toEqual([]);
});

test.each([
  [
    "groups: [{ any: [{ all: [{ any: [{ query: a, is: 1 }] }] }] }]",
    '"any" ใช้ตรงนี้ไม่ได้ เพราะซ้อนกลุ่มได้ไม่เกิน 2 ชั้น',
  ],
  ["groups: [{ any: [] }]", '"any" ต้องไม่ว่าง'],
  [
    "groups: [{ any: [{ query: a, is: 1 }], all: [{ query: a, is: 1 }] }]",
    '"0" ต้องมีหนึ่งอย่างจาก all, any',
  ],
  ["groups: [{ any: [{ query: a }] }]", '"0" ต้องใส่ is ด้วย เช่น is: vip'],
  [
    "groups: [{ any: [{ query: a, body: b, is: 1 }] }]",
    '"0" ต้องมีหนึ่งอย่างจาก query, header, body, text, all, any',
  ],
  [
    'groups: [{ any: [{ text: { regex: "x" }, is: 1 }] }]',
    '"is" ใช้ได้กับ query, header และ body เท่านั้น',
  ],
  [
    "groups: [{ any: [{ all: [{ query: a, is: 1 }], off: true }] }]",
    '"0" off และ note ใช้กับเงื่อนไข ไม่ใช่กับกลุ่ม',
  ],
  [
    "groups: [{ any: [{ qurey: a, is: 1 }] }]",
    'field "qurey" ไม่รู้จัก หมายถึง "query" ใช่ไหม',
  ],
  ["query: { a: { not: { exists: true } } }", 'field "exists" ใช้ตรงนี้ไม่ได้'],
])("%s is refused", (matcher, message) => {
  expect(problems(matcher)).toEqual([message]);
});

const parsed = (matcher: string, top?: string) =>
  parseMock("m.yaml", mock(matcher, top)).mock;

test.each([
  ["query: { a: 1 }", undefined],
  ["query: { a: { not: 1 } }", 2],
  ["body: { fields: { a: { not: 1 } } }", 2],
  ["off: { headers: { a: { not: 1 } } }", 2],
  ["groups: [{ any: [{ query: a, is: 1 }] }]", 2],
])("%s is saved as version %s", (matcher, version) => {
  expect(withVersion(parsed(matcher)).schemaVersion).toBe(version);
});

test("a file that needs no newer version keeps its own", () => {
  const same = (file: MockFile) => expect(withVersion(file)).toBe(file);
  same(parsed("query: { a: 1 }", "schemaVersion: 1\n"));
  same(parsed("query: { a: 1 }", "schemaVersion: 2\n"));
  const { matchers: _matchers, ...bare } = parsed("query: { a: 1 }");
  same(bare);
});

test("a matcher whose only group is off has no conditions", () => {
  const { matchers = [] } = parsed(
    "groups: [{ any: [{ query: a, is: 1, off: true }] }]",
  );
  expect(hasConditions(matchers[0] as Matcher)).toBe(false);
});

test("an example request takes one choice that has a known value", () => {
  const { matchers = [] } = parsed(`query: { name: xxx, role: { not: admin } }
    headers: { X-A: { exists: true } }
    groups:
      - any: [{ body: type, is: { regex: "v.*" } }, { body: type, is: gold }]
      - all: [{ header: X-A, is: 1 }, { body: a, is: { exists: true } }]
      - any: [{ query: b, is: { exists: true } }]`);
  expect(exampleOf(matchers[0] as Matcher)).toEqual({
    id: "one",
    response: "ok",
    query: { name: "xxx", b: { exists: true } },
    headers: { "X-A": 1 },
    body: { fields: { type: "gold", a: { exists: true } } },
  });
});

test("an example keeps a body regex and its own sample", () => {
  const { matchers = [] } = parsed(`check: { url: /m }
    groups: [{ all: [{ text: { regex: "x" } }] }]`);
  expect(exampleOf(matchers[0] as Matcher)).toEqual({
    id: "one",
    response: "ok",
    body: { regex: "x" },
    check: { url: "/m" },
  });
  expect(
    exampleOf({
      id: "two",
      groups: [{ all: [{ text: { not: { regex: "x" } } }] }],
    }),
  ).toEqual({ id: "two" });
});
