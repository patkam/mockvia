import { expect, test } from "vitest";
import { fieldsFromJson } from "../src/index.js";

test("a pasted part of a JSON body becomes field conditions", () => {
  expect(
    fieldsFromJson({
      username: "user",
      user: { address: { city: "กรุงเทพ" }, tags: [] },
      items: [{ id: 1 }, { id: { regex: "\\d+", ignoreCase: true } }],
      note: null,
    }),
  ).toEqual({
    fields: {
      username: "user",
      "user.address.city": "กรุงเทพ",
      "user.tags": { exists: true },
      "items[0].id": 1,
      "items[1].id": { regex: "\\d+", ignoreCase: true },
      note: null,
    },
    problems: [],
  });
});

test("a list at the top keeps its indexes", () => {
  expect(fieldsFromJson([{ id: 1 }]).fields).toEqual({ "[0].id": 1 });
});

test("what cannot become a condition is reported", () => {
  expect(fieldsFromJson("text")).toEqual({
    fields: {},
    problems: ["ต้องเป็น object หรือ array ของ JSON"],
  });
  const { fields, problems } = fieldsFromJson({ "a.b": 1, c: 2 });
  expect(fields).toEqual({ c: 2 });
  expect(problems).toEqual([expect.stringContaining('"a.b"')]);
});
