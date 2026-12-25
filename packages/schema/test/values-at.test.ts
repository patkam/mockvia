import { expect, test } from "vitest";
import { parseFieldPath, valuesAt } from "../src/index.js";

const body = { items: [{ id: 1 }, { id: 2 }, "x"], user: null };

test.each([
  ["items[1].id", [2]],
  ["items[*].id", [1, 2]],
  ["items[9]", []],
  ["items.id", []],
  ["user", [null]],
  ["user.name", []],
])("%s reads %j", (path, values) => {
  expect(valuesAt(body, parseFieldPath(path))).toEqual(values);
});
