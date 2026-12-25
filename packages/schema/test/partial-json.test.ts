import { expect, test } from "vitest";
import { fieldsFromJson, jsonFromFields } from "../src/index.js";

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

test("conditions become a JSON shape that reads back the same", () => {
  const fields = {
    username: "user",
    "user.address.city": "กรุงเทพ",
    "user.tags": { exists: true },
    "items[0].id": 1,
    "items[1].id": { regex: "\\d+", ignoreCase: true },
    note: null,
  };
  const { json, left } = jsonFromFields(fields);
  expect(left).toEqual([]);
  expect(json).toEqual({
    username: "user",
    user: { address: { city: "กรุงเทพ" }, tags: {} },
    items: [{ id: 1 }, { id: { regex: "\\d+", ignoreCase: true } }],
    note: null,
  });
  expect(fieldsFromJson(json).fields).toEqual(fields);
  expect(jsonFromFields({ "[0].id": 1 })).toEqual({
    json: [{ id: 1 }],
    left: [],
  });
  expect(jsonFromFields({})).toEqual({ json: {}, left: [] });
});

test("conditions that JSON cannot show are left out", () => {
  const { json, left } = jsonFromFields({
    a: 1,
    "a.b": 2,
    "a[0]": 3,
    "list[*].id": 1,
    "gap[2]": 1,
    gone: { exists: false },
    "bad..path": 1,
    "tags[0]": "x",
    "tags.name": "y",
    tags: { exists: true },
    __proto__x: 1,
  });
  expect(json).toEqual({ a: 1, tags: ["x"], __proto__x: 1 });
  expect(left).toEqual([
    "a.b",
    "a[0]",
    "list[*].id",
    "gap[2]",
    "gone",
    "bad..path",
    "tags.name",
    "tags",
  ]);
});
