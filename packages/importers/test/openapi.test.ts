import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readImport } from "../src/index.js";
import { answering, filesIn, importOf, openApi } from "./files.js";

const petstore = `openapi: 3.0.3
info: { title: Pet store, version: 1.0.0 }
servers: [{ url: "https://pets.example.com/{version}/", variables: { version: { default: v1 } } }]
paths:
  /pets:
    parameters: [{ name: limit, in: query, schema: { type: integer } }]
    get:
      responses:
        "200":
          description: All pets
          headers: { X-Next: { schema: { type: string }, example: page-2 } }
          content:
            application/json:
              schema: { type: array, items: { $ref: "models/pet.yaml#/Pet" } }
        default: { $ref: "#/components/responses/Failed" }
    post:
      responses:
        "201":
          description: Created
          content: { application/json: { schema: { $ref: "models/pet.yaml#/Pet" } } }
  /pets/{pet-id}:
    get:
      responses:
        "200":
          description: One pet
          content:
            application/json:
              examples: { cat: { value: { id: 7, name: "Tom {{x}}" } } }
        "404": { description: Not found }
        4XX: { $ref: "#/components/responses/Failed" }
    delete:
      responses:
        "204": { description: Deleted, content: { application/json: { schema: { type: object } } } }
  /files/{name}.csv:
    get:
      responses: { "200": { description: File, content: { text/csv: { schema: { type: string }, example: "a,b" } } } }
components:
  responses:
    Failed:
      description: Failed
      content: { application/problem+json: { schema: { $ref: "models/error.yaml" } } }
`;

const models = {
  "models/pet.yaml": `Pet:
  type: object
  required: [id, name]
  properties:
    id: { type: integer }
    name: { type: string, example: Tom }
    parent: { $ref: "#/Pet" }
`,
  "models/error.yaml":
    "type: object\nproperties: { code: { type: integer, example: 5 } }\n",
};

describe("an OpenAPI 3 file", () => {
  it("gives a mock for every operation, following $ref into other files", async () => {
    const folder = await filesIn({ "api.yaml": petstore, ...models });
    const location = join(folder, "api.yaml");
    const read = await readImport(location, { mocks: [] });
    expect(read).toMatchObject({
      kind: "openapi",
      title: "Pet store",
      basePath: "/v1",
      usesBasePath: true,
      problems: [],
    });
    const mocks = read.mocks.map(({ mock }) => mock);
    expect(mocks.map(({ method, url }) => [method, url])).toEqual([
      ["GET", "/v1/pets"],
      ["POST", "/v1/pets"],
      ["GET", "/v1/pets/:pet_id"],
      ["DELETE", "/v1/pets/:pet_id"],
      ["GET", { regex: "^/v1/files/[^/]+\\.csv$" }],
    ]);
    const [list, , one, remove, file] = mocks;
    expect(list?.default).toBe("ok");
    expect(Object.values(list?.responses ?? {})).toEqual([
      expect.objectContaining({
        status: 200,
        headers: { "X-Next": "page-2" },
        body: [expect.objectContaining({ id: 0, name: "Tom" })],
      }),
      expect.objectContaining({
        status: 500,
        headers: { "Content-Type": "application/problem+json" },
        body: { code: 5 },
      }),
    ]);
    expect(Object.values(one?.responses ?? {})).toMatchObject([
      { status: 200, body: { id: 7 } },
      { status: 404 },
      { status: 400, body: { code: 5 } },
    ]);
    expect(Object.values(remove?.responses ?? {})[0]).not.toHaveProperty(
      "body",
    );
    expect(Object.values(file?.responses ?? {})[0]).toMatchObject({
      headers: { "Content-Type": "text/csv" },
      body: "a,b",
    });
  });

  it("offers to replace, not to repeat, what was imported before", async () => {
    const folder = await filesIn({ "api.yaml": petstore, ...models });
    const location = join(folder, "api.yaml");
    const first = (await readImport(location, { mocks: [] })).mocks;
    const mocks = first.map(({ mock }) => ({ ...mock, order: 3 }));
    const again = (await readImport(location, { mocks })).mocks;
    expect(again.map(({ replaces }) => replaces)).toEqual(
      mocks.map(({ id }) => id),
    );
    expect(again.map(({ mock }) => mock)).toEqual(mocks);
  });

  it("leaves out the base path when the real API URL has it, or when told to", async () => {
    const document = openApi(
      { "/a": answering({ type: "string" }) && { get: answering({}) } },
      { servers: [{ url: "/api" }] },
    );
    const urlWith = async (options: object) =>
      (await importOf(document, options)).mocks[0]?.mock.url;
    expect(await urlWith({})).toBe("/api/a");
    expect(await urlWith({ targetPath: "/api" })).toBe("/a");
    expect(await urlWith({ usesBasePath: false })).toBe("/a");
  });

  it("tells what it left out and why", async () => {
    const read = await importOf(
      openApi(
        {
          "x-note": {},
          "/a": {
            summary: "A",
            "x-more": 1,
            trace: { responses: {} },
            get: { responses: { 101: { description: "?" }, "x-r": {} } },
          },
          "/img": {
            get: {
              responses: { 200: { content: { "image/png": {} } } },
            },
          },
          "/c/{x}": { get: { responses: { 418: { description: "Tea" } } } },
          "/c/{y}": { get: { responses: {} } },
          "/bad": {
            get: answering({ $ref: "#/components/schemas/Missing" }),
          },
        },
        { webhooks: { sent: {} } },
      ),
    );
    expect(read.problems.map(({ place }) => place)).toEqual([
      expect.stringContaining("GET /bad"),
      "TRACE /a",
      "webhooks",
      "GET /c/:y",
    ]);
    const notes = Object.fromEntries(
      read.mocks.map(({ mock, notes }) => [mock.url, notes.length]),
    );
    expect(notes).toEqual({ "/a": 2, "/img": 1, "/c/:x": 0, "/bad": 0 });
    expect(read.mocks.at(-2)?.mock.responses).toMatchObject({
      [read.mocks.at(-2)?.mock.default ?? ""]: { status: 418 },
    });
  });
});

describe("the sample body", () => {
  const sampleOf = async (schema: unknown, more = {}) => {
    const { mocks } = await importOf(
      openApi({ "/a": { get: answering(schema, more) } }),
    );
    return mocks[0]?.mock.responses.ok;
  };
  const bodyOf = async (schema: unknown) => (await sampleOf(schema))?.body;

  it.each([
    [{ type: "integer", minimum: 3 }, 3],
    [{ type: "string", enum: ["a", "b"] }, '"a"'],
    [{ type: "boolean" }, true],
    [{ const: 5 }, 5],
    [{ type: "string", default: "x" }, '"x"'],
    [{ type: "array", items: { type: "number" }, example: [1, 2] }, [1, 2]],
    [
      {
        allOf: [
          { properties: { a: { example: 1 } } },
          { properties: { b: { example: 2 } } },
        ],
      },
      { a: 1, b: 2 },
    ],
    [
      { oneOf: [{ properties: { a: { example: 1 } } }, { type: "string" }] },
      { a: 1 },
    ],
    [
      { anyOf: [{ type: "null" }, { properties: { a: { example: 1 } } }] },
      { a: 1 },
    ],
    [
      { type: "object", additionalProperties: { type: "integer" } },
      expect.any(Object),
    ],
  ])("of %j", async (schema, body) => {
    expect(await bodyOf(schema)).toEqual(body);
  });

  it("follows the format of a text", async () => {
    const formats = ["date", "date-time", "email", "uuid", "uri"];
    const properties = Object.fromEntries(
      formats.map((format) => [format, { type: "string", format }]),
    );
    const body = (await bodyOf({ properties })) as Record<string, string>;
    expect(body.date).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(body["date-time"]).toMatch(/T/);
    expect(body.email).toContain("@");
    expect(body.uuid).toMatch(/^[\da-f-]{36}$/);
    expect(body.uri).toMatch(/^https?:/);
  });

  it("stops in a schema that holds itself", async () => {
    const node = {
      type: "object",
      required: ["next"],
      properties: { next: { $ref: "#/components/schemas/Node" } },
    };
    const { mocks } = await importOf(
      openApi(
        { "/a": { get: answering({ $ref: "#/components/schemas/Node" }) } },
        { components: { schemas: { Node: node } } },
      ),
    );
    expect(JSON.stringify(mocks).length).toBeLessThan(2000);
  });

  it("stays small when a schema has thousands of optional fields", async () => {
    const wide = (depth: number): unknown => ({
      properties: Object.fromEntries(
        Array.from({ length: 12 }, (_, index) => [
          `f${index}`,
          depth === 0 ? { type: "string" } : wide(depth - 1),
        ]),
      ),
    });
    expect(JSON.stringify(await bodyOf(wide(3))).length).toBeLessThan(100_000);
  });

  it("reads an example written as text and never fills it as a template", async () => {
    const written = await sampleOf({}, { example: '{"a":"{{x}}"}' });
    expect(written?.body).not.toEqual({ a: "{{x}}" });
    expect(written?.body).toMatchObject({ a: expect.stringContaining("x") });
    expect((await sampleOf({}, { example: "{no" }))?.headers).toEqual({
      "Content-Type": "application/json",
    });
  });
});

it("reads Swagger 2.0", async () => {
  const read = await importOf({
    swagger: "2.0",
    info: { title: "Old" },
    basePath: "/v2/",
    produces: ["application/xml", "application/json"],
    paths: {
      "/users/{id}": {
        get: {
          responses: {
            200: {
              description: "OK",
              schema: { $ref: "#/definitions/User" },
              headers: { "X-Limit": { type: "integer" } },
            },
          },
        },
        put: {
          produces: ["application/json"],
          responses: {
            200: { examples: { "application/json": { done: true } } },
            400: { description: "Bad" },
          },
        },
        delete: { produces: ["text/plain"], responses: { default: {} } },
      },
    },
    definitions: {
      User: { type: "object", properties: { name: { example: "Ann" } } },
    },
  });
  expect(read).toMatchObject({ kind: "swagger", basePath: "/v2" });
  expect(read.mocks.map(({ mock }) => mock)).toMatchObject([
    {
      url: "/v2/users/:id",
      responses: { ok: { body: { name: "Ann" }, headers: { "X-Limit": "0" } } },
    },
    { method: "PUT", responses: { ok: { body: { done: true } } } },
    { method: "DELETE", responses: { ok: { status: 200 } } },
  ]);
});
