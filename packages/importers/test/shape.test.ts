import { expect, it } from "vitest";
import { kindOf } from "../src/index.js";
import { schemaShape } from "../src/schema-shape.js";
import { answering, importOf, openApi } from "./files.js";

const variantsOf = (schema: unknown) =>
  schemaShape(schema)
    .variants()
    .map(({ kinds, isNullable, fields, others }) => ({
      kinds: kinds && [...kinds],
      isNullable,
      fields: [...fields].map(([name, { isRequired }]) =>
        isRequired ? `${name}!` : name,
      ),
      isOpen: others !== undefined,
    }));

it("joins allOf and lists each choice of oneOf", () => {
  expect(
    variantsOf({
      type: "object",
      allOf: [
        { required: ["id"], properties: { id: { type: "integer" } } },
        { type: "object", nullable: true },
      ],
      oneOf: [
        { properties: { a: {} }, additionalProperties: true },
        { properties: { b: {}, secret: { writeOnly: true } } },
      ],
    }),
  ).toEqual([
    { kinds: ["object"], isNullable: true, fields: ["id!", "a"], isOpen: true },
    {
      kinds: ["object"],
      isNullable: true,
      fields: ["id!", "b"],
      isOpen: false,
    },
  ]);
  expect(variantsOf({ type: ["string", "null"] })).toMatchObject([
    { isNullable: true },
  ]);
  expect(variantsOf(true)).toEqual([
    { kinds: undefined, isNullable: true, fields: [], isOpen: true },
  ]);
});

it("samples within the limits of a schema", () => {
  const sample = (schema: unknown) => schemaShape(schema).sample();
  expect(sample({ type: "number", maximum: -2 })).toBe(-2);
  expect(
    sample({ type: "array", minItems: 3, items: { type: "number" } }),
  ).toEqual([0, 0, 0]);
  expect(sample({ type: "array" })).toEqual([]);
  expect(sample({ examples: ["a", "b"] })).toBe("a");
  expect(sample({ type: "null" })).toBeNull();
});

it("names the kind of a value", () => {
  expect([1, "a", true, null, [], {}, undefined].map(kindOf)).toEqual([
    "number",
    "string",
    "boolean",
    "null",
    "array",
    "object",
    "null",
  ]);
});

it("leaves out what Mockvia cannot keep", async () => {
  const { mocks, problems } = await importOf(
    openApi({ "/a b?c": { get: answering({ type: "string" }) }, x: {} }),
  );
  expect(mocks.length + problems.length).toBe(1);
});
