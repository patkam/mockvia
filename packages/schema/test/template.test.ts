import { expect, test } from "vitest";
import { anyItem, parseTemplate, templateProblem } from "../src/index.js";

test.each([
  ["สวัสดี", ["สวัสดี"]],
  ["", [""]],
  [
    "สวัสดี {{ body.user.name }}!",
    [
      "สวัสดี ",
      {
        text: "{{ body.user.name }}",
        expression: { source: "body", path: ["user", "name"] },
      },
      "!",
    ],
  ],
  [
    "{{body}}",
    [{ text: "{{body}}", expression: { source: "body", path: [] } }],
  ],
  [
    "{{body[0].id}}",
    [
      {
        text: "{{body[0].id}}",
        expression: { source: "body", path: [0, "id"] },
      },
    ],
  ],
  [
    "{{query.filter[name]}}",
    [
      {
        text: "{{query.filter[name]}}",
        expression: { source: "query", name: "filter[name]" },
      },
    ],
  ],
  ["\\{{name}} }}", ["{{name}} }}"]],
])("reads the template %s", (text, parts) => {
  expect(parseTemplate(text)).toEqual(parts);
});

test.each([
  ["{{query.page | 1}}", 1],
  ['{{query.page | "1"}}', "1"],
  ["{{query.name | ไม่มีชื่อ}}", "ไม่มีชื่อ"],
  ["{{state.cart | []}}", []],
])("reads the fallback of %s", (text, fallback) => {
  expect(parseTemplate(text)).toEqual([expect.objectContaining({ fallback })]);
});

test.each([
  ["{{state.cart}}", { read: "list" }],
  ["{{state.cart.count}}", { read: "count" }],
  [
    "{{state.cart[params.id]}}",
    { read: "item", key: { source: "params", name: "id" }, path: [] },
  ],
  [
    "{{state.cart[body.items[0].id].price}}",
    {
      read: "item",
      key: { source: "body", path: ["items", 0, "id"] },
      path: ["price"],
    },
  ],
  [
    "{{state.cart[101]}}",
    { read: "item", key: { source: "text", value: "101" }, path: [] },
  ],
  [
    '{{state.cart["a b"].tags[0]}}',
    {
      read: "item",
      key: { source: "text", value: "a b" },
      path: ["tags", 0],
    },
  ],
])("reads the state template %s", (text, expression) => {
  expect(parseTemplate(text)).toEqual([
    { text, expression: { source: "state", store: "cart", ...expression } },
  ]);
});

test.each([
  ["{{fake.name}}", { kind: "name" }],
  ["{{ fake.uuid }}", { kind: "uuid" }],
  ["{{fake.number}}", { kind: "number", least: 1, most: 100 }],
  ["{{fake.number -5  5}}", { kind: "number", least: -5, most: 5 }],
])("reads the fake template %s", (text, expression) => {
  expect(parseTemplate(text)).toEqual([
    { text, expression: { source: "fake", ...expression } },
  ]);
});

test.each([
  ["{{fake.nmae}}", 'หมายถึง "fake.name" ใช่ไหม'],
  ["{{fake}}", "ใช้ได้คือ fake.name, fake.email"],
  ["{{fake.name.first}}", "fake.name ใช้เดี่ยวๆ"],
  ["{{fake.number 1}}", "เช่น fake.number 1 100"],
  ["{{fake.number 5 1}}", "เช่น fake.number 1 100"],
  ["{{fake.number 1 99999999999999999999}}", "เช่น fake.number 1 100"],
  ["{{body.name", "ขาด }} ปิดท้าย"],
  ["{{}}", "ใช้ได้คือ body, query"],
  ["{{boddy.name}}", 'หมายถึง "body" ใช่ไหม'],
  ["{{query}}", "ต้องระบุชื่อ เช่น query.id"],
  ["{{now.year}}", "now ใช้เดี่ยวๆ"],
  ["{{body..name}}", "path ของ field ผิด"],
  ["{{body.items[*].id}}", "ใช้ [*] ใน template ไม่ได้"],
  ["{{query.page | }}", "ไม่มีค่าสำรองหลัง |"],
  ["{{state}}", "ต้องระบุชื่อ store"],
  ["{{state.cart.total}}", "ใช้ได้แค่ .count หรือ [key]"],
  ["{{state.cart[params.id}}", "ขาด ] ปิดท้าย"],
  ["{{state.cart[oops]}}", 'ไม่รู้จัก "oops"'],
])("explains what is wrong with %s", (text, message) => {
  expect(templateProblem(text)).toContain(message);
});

test("a good template has no problem", () => {
  expect(templateProblem("{{uuid}} {{now}}")).toBeUndefined();
  expect(anyItem).toBeTypeOf("symbol");
});
