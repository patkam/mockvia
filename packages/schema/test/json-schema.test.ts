import { readFile } from "node:fs/promises";
import { Ajv } from "ajv";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { mockJsonSchema, projectJsonSchema } from "../src/index.js";

const ajv = new Ajv({ strict: false, validateFormats: false });
const example = async (file: string): Promise<unknown> =>
  parse(
    await readFile(
      new URL(`../../../examples/shop-demo/${file}`, import.meta.url),
      "utf8",
    ),
  );

test("the JSON Schema of a mock accepts the example and rejects a typo", async () => {
  const check = ajv.compile(mockJsonSchema());
  const mock = (await example("routes/users-search.yaml")) as object;
  expect(check(mock)).toBe(true);
  expect(check({ ...mock, defualt: "a" })).toBe(false);
  expect(check({ ...mock, method: "FETCH" })).toBe(false);
});

test("the JSON Schema of a project accepts the example and rejects a wrong port", async () => {
  const check = ajv.compile(projectJsonSchema());
  const project = (await example("mockvia.yaml")) as object;
  expect(check(project)).toBe(true);
  expect(check({ ...project, port: 0 })).toBe(false);
});
