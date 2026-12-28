import { describe, expect, it } from "vitest";
import { apiWith, openProject, userMock, userSchema } from "./project.js";

const openapi = "api.yaml";
const ann = { id: 1, name: "Ann", age: 3 };

const open = (
  mocks: Parameters<typeof openProject>[0],
  schema: unknown = userSchema,
  paths = {},
) => openProject(mocks, { openapi }, { [openapi]: apiWith(schema, paths) });

describe("comparing with OpenAPI", () => {
  it("names the mock and the field when OpenAPI loses a field", async () => {
    const project = await open([userMock(ann)]);
    expect(await project.check("openapi")).toEqual({
      "user/ok": { result: "same", changes: [] },
    });
    const { age: _age, ...properties } = userSchema.properties;
    await project.write(openapi, apiWith({ ...userSchema, properties }));
    expect(await project.check("openapi")).toEqual({
      "user/ok": {
        result: "changed",
        changes: [{ kind: "removed", path: "age", mock: "number" }],
      },
    });
  });

  it("tells a missing required field from an optional one", async () => {
    const project = await open([userMock({ id: 1, name: "Ann" })]);
    const age = {
      kind: "added",
      path: "age",
      real: "number",
      isOptional: true,
    };
    expect((await project.check("openapi"))["user/ok"]).toEqual({
      result: "same",
      changes: [age],
    });
    await project.writeMock(userMock({ id: "1" }));
    expect((await project.check("openapi"))["user/ok"]).toEqual({
      result: "changed",
      changes: [
        { kind: "type", path: "id", mock: "string", real: "number" },
        { kind: "added", path: "name", real: "string" },
        age,
      ],
    });
  });

  it("compares the item of $repeat and keeps the repeat when fixing", async () => {
    const list = { type: "array", items: userSchema };
    const repeat = (item: object) => ({ $repeat: 20, item });
    const name = "{{fake.name}}";
    const project = await open(
      [userMock(repeat({ id: "{{fake.number}}", name, old: 1 }))],
      list,
    );
    expect((await project.check("openapi"))["user/ok"]).toEqual({
      result: "changed",
      changes: [
        { kind: "removed", path: "[*].old", mock: "number" },
        { kind: "added", path: "[*].age", real: "number", isOptional: true },
      ],
    });
    const { mock } = await project.propose({ mock: "user" });
    expect(mock.responses.ok?.body).toEqual(
      repeat({ id: "{{fake.number}}", name, old: 1, age: 20 }),
    );
    await project.writeMock(userMock(repeat({ id: 1, name })));
    await project.write(openapi, apiWith(userSchema));
    expect((await project.check("openapi"))["user/ok"]).toEqual({
      result: "changed",
      changes: [{ kind: "type", path: "", mock: "array", real: "object" }],
    });
  });

  it("looks inside lists, choices, templates and odd names", async () => {
    const schema = {
      properties: {
        list: { type: "array", items: userSchema },
        "a.b": { type: "string" },
        pick: { oneOf: [{ type: "string" }, userSchema] },
        maybe: { type: ["integer", "null"] },
        free: {},
      },
    };
    const body = {
      list: [ann, { id: 2, name: "Bob" }, { id: 3 }],
      "a.b": 1,
      pick: { id: 1, name: "x", age: 1 },
      maybe: null,
      free: [1],
      "x.y": "{{params.id}}",
    };
    const project = await open([userMock(body)], schema);
    expect((await project.check("openapi"))["user/ok"]?.changes).toEqual([
      { kind: "added", path: "list[*].age", real: "number", isOptional: true },
      { kind: "added", path: "list[*].name", real: "string" },
      { kind: "type", path: '["a.b"]', mock: "number", real: "string" },
      { kind: "removed", path: '["x.y"]', mock: "template" },
    ]);
  });

  it("finds the path with or without the base path, and the closest one", async () => {
    const paths = {
      "/users/me": {
        get: {
          responses: {
            200: { content: { "application/json": { schema: { const: 1 } } } },
          },
        },
      },
    };
    const project = await open(
      [
        userMock(1, { id: "me", url: "/v1/users/me" }),
        userMock(ann, { id: "one", url: "/v1/users/7" }),
      ],
      userSchema,
      paths,
    );
    const checked = await project.check("openapi");
    expect(checked["me/ok"]?.result).toBe("same");
    expect(checked["one/ok"]?.result).toBe("same");
  });

  it("says what is gone and what cannot be compared", async () => {
    const json = { "Content-Type": "application/json" };
    const project = await open([
      userMock(1, { id: "gone", url: "/gone" }),
      userMock(1, { id: "method", method: "PUT" }),
      userMock(1, { id: "any", method: "ANY" }),
      userMock(1, { id: "regex", url: { regex: "^/users/1$" } }),
      userMock(1, { id: "star", url: "/users/*" }),
      userMock(1, {
        id: "many",
        responses: {
          fault: { fault: "timeout" },
          tea: { status: 418 },
          none: { status: 404 },
          message: { status: 404, body: { a: 1 } },
          page: { status: 503, body: "<p>" },
          empty: { status: 204 },
          bare: { status: 200 },
          text: { status: 200, body: "hi" },
          written: { headers: json, body: JSON.stringify(ann) },
          wrong: { headers: json, body: "{no" },
          slot: { body: "{{params.id}}" },
        },
        default: "none",
      }),
    ]);
    const checked = await project.check("openapi");
    const results = Object.fromEntries(
      Object.entries(checked).map(([key, { result }]) => [key, result]),
    );
    expect(results).toEqual({
      "gone/ok": "changed",
      "method/ok": "changed",
      "any/ok": "unchecked",
      "regex/ok": "unchecked",
      "star/ok": "unchecked",
      "many/fault": "unchecked",
      "many/tea": "unchecked",
      "many/none": "same",
      "many/message": "unchecked",
      "many/page": "unchecked",
      "many/empty": "same",
      "many/bare": "changed",
      "many/text": "changed",
      "many/written": "same",
      "many/wrong": "changed",
      "many/slot": "same",
    });
    for (const { result, reason, changes } of Object.values(checked)) {
      if (result === "unchecked") expect(reason).toMatch(/\p{Script=Thai}/u);
      if (result === "changed") {
        expect(reason ?? changes[0]?.kind).toBeTruthy();
      }
    }
  });

  it("needs to know where OpenAPI is", async () => {
    const project = await openProject([userMock(ann)]);
    await expect(project.check("openapi")).rejects.toThrow("OpenAPI");
  });
});

describe("a fix from OpenAPI", () => {
  it("adds the missing fields, and the next check says it is the same", async () => {
    const mock = userMock({ id: 5 }, { check: { url: "/users/1" } });
    const project = await open([mock]);
    expect((await project.check("openapi"))["user/ok"]?.result).toBe("changed");
    const { mock: fixed, secrets } = await project.propose({ mock: "user" });
    expect(secrets).toEqual([]);
    expect(fixed.responses.ok).toEqual({
      status: 200,
      body: { id: 5, name: "Ann", age: 20 },
    });
    await project.writeMock(fixed);
    expect((await project.check("openapi"))["user/ok"]).toEqual({
      result: "same",
      changes: [],
    });
  });

  it("can take the whole response but keeps what QA set", async () => {
    const project = await open([
      userMock(undefined, {
        responses: {
          ok: {
            label: { th: "พบ" },
            status: 200,
            headers: { "X-Old": "1" },
            body: { old: true },
            delayMs: 5,
          },
        },
      }),
    ]);
    const { mock } = await project.propose({ mock: "user", way: "replace" });
    expect(mock.responses.ok).toEqual({
      label: { th: "พบ" },
      status: 200,
      body: { id: 0, name: "Ann", age: 20 },
      delayMs: 5,
    });
  });

  it("keeps a body written as text, and refuses when numbers would change", async () => {
    const headers = { "Content-Type": "application/json" };
    const written = (body: string) =>
      userMock(0, { responses: { ok: { headers, body } } });
    const project = await open([written('{"id":1}')]);
    const { mock } = await project.propose({ mock: "user" });
    expect(mock.responses.ok?.body).toBe('{"id":1,"name":"Ann","age":20}');
    await project.writeMock(written('{"id":12345678901234567890}'));
    await expect(project.propose({ mock: "user" })).rejects.toThrow("JSON");
  });

  it("refuses what is not there", async () => {
    const project = await open([
      userMock(ann),
      userMock(ann, { id: "gone", url: "/gone" }),
    ]);
    await expect(project.propose({ mock: "none" })).rejects.toThrow("none");
    await expect(project.propose({ mock: "gone" })).rejects.toThrow("OpenAPI");
  });
});
