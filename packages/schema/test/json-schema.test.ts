import { readFile } from "node:fs/promises";
import { Ajv } from "ajv";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { mockJsonSchema, projectJsonSchema } from "../src/index.js";

const ajv = new Ajv({ strict: false, validateFormats: false });
const checkMock = ajv.compile(mockJsonSchema());
const checkProject = ajv.compile(projectJsonSchema());
const example = async (file: string): Promise<unknown> =>
  parse(
    await readFile(
      new URL(`../../../examples/shop-demo/${file}`, import.meta.url),
      "utf8",
    ),
  );

test("the JSON Schema of a mock accepts the example and rejects a typo", async () => {
  const mock = (await example("routes/users-search.yaml")) as object;
  expect(checkMock(mock)).toBe(true);
  expect(checkMock({ ...mock, defualt: "a" })).toBe(false);
  expect(checkMock({ ...mock, method: "FETCH" })).toBe(false);
});

test("the JSON Schema of a project accepts the example and rejects a wrong port", async () => {
  const project = (await example("mockvia.yaml")) as object;
  expect(checkProject(project)).toBe(true);
  expect(checkProject({ ...project, port: 0 })).toBe(false);
});

test("the JSON Schemas know state, templates and the conditions of the server", () => {
  const cart = parse(`
id: post-cart
method: POST
url: /cart
order: 1
state: cart
default: added
responses:
  added:
    status: 201
    state: { add: "{{body}}" }
    body: { ok: true, count: "{{state.cart.count}}" }
matchers:
  - id: again
    query: { a: { exists: false } }
    exactQuery: true
    headers: { X-User: { regex: "a.*" } }
    state: { has: "{{body.id}}" }
    response: added
`) as object;
  expect(checkMock(cart), JSON.stringify(checkMock.errors)).toBe(true);
  expect(checkMock({ ...cart, state: { name: "cart" } })).toBe(false);
  const settings = {
    name: "x",
    cors: false,
    matchHeader: false,
    timeoutMs: 1000,
    matchBodyBytes: 1000,
    state: { cart: { key: "sku", limit: 10 } },
  };
  expect(checkProject(settings)).toBe(true);
  expect(checkProject({ ...settings, cors: "off" })).toBe(false);
});
