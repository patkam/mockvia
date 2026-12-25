import { expect, test } from "vitest";
import {
  formatJson,
  jsonProblem,
  minifyJson,
  readJson,
  writeJson,
} from "../src/model/json-text.js";

test("formatting keeps key order, duplicate-looking numbers and templates", () => {
  const text =
    '{"b":1.0,"a":[1,{"id":{{body.id}}}],"e":{},"l":[],"s":"{{x}} :,"}';
  const formatted = formatJson(text) as string;
  expect(formatted).toBe(`{
  "b": 1.0,
  "a": [
    1,
    {
      "id": {{body.id}}
    }
  ],
  "e": {},
  "l": [],
  "s": "{{x}} :,"
}`);
  expect(formatJson(formatted)).toBe(formatted);
  expect(minifyJson(formatted)).toBe(text);
  expect(formatJson("{")).toBeUndefined();
  expect(minifyJson("nope")).toBeUndefined();
});

test("a bare template reads as a string and a long number is reported", () => {
  expect(readJson('{"a":{{body.id}},"b":true}')).toEqual({
    ok: true,
    value: { a: "{{body.id}}", b: true },
    lossy: false,
  });
  expect(readJson('{"id":12345678901234567890}')).toMatchObject({
    ok: true,
    lossy: true,
  });
  expect(readJson("[")).toMatchObject({ ok: false });
  expect(writeJson({ a: 1 })).toBe('{\n  "a": 1\n}');
});

test.each([
  ["", "empty", 1, 1, ""],
  ['{\n  "a": 1,\n}', "unexpected", 3, 1, "}"],
  ['{"a" 1}', "unexpected", 1, 6, "1"],
  ["{a: 1}", "unexpected", 1, 2, "a"],
  ["{1: 1}", "unexpected", 1, 2, "1"],
  ["[1 2]", "unexpected", 1, 4, "2"],
  ["[01]", "unexpected", 1, 2, "01"],
  ['["a\tb"]', "unexpected", 1, 2, '"a\tb"'],
  ['["ก', "unexpected", 1, 2, '"ก'],
  ['{"a":', "unfinished", 1, 6, ""],
  ['{"a": 1', "unfinished", 1, 8, ""],
  ["{} x", "unexpected", 1, 4, "x"],
  ["{} []", "extra", 1, 4, "["],
])("%j is %s", (text, code, line, column, wrong) => {
  expect(jsonProblem(text)).toMatchObject({ code, line, column, text: wrong });
});
