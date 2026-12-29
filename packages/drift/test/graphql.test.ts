import type { MockFile } from "@mockvia/schema";
import { expect, test } from "vitest";
import { checkUnasked } from "../src/index.js";
import { openProject, startApi } from "./project.js";

const sdl = (user = "id: ID! name: String age: Int boss: User") => `
interface Being { id: ID! }
type User implements Being { ${user} }
type Bot implements Being { id: ID! version: Float }
type Query { user(id: ID!): User being: Being users: [User!]! }
type Mutation { rename(id: ID!, name: String!): User }
`;

const file = "schema.graphql";

const mockOf = (
  graphql: MockFile["graphql"],
  body: unknown,
  more: object = {},
) =>
  ({
    id: "m",
    method: "POST",
    url: "/graphql",
    graphql,
    default: "ok",
    responses: { ok: { body } },
    ...more,
  }) as MockFile;

const open = (mocks: MockFile[], schema = sdl()) =>
  openProject(mocks, { graphql: file }, { [file]: schema });

const ann = { id: "1", name: "Ann", age: 3 };
const query = (text: string, variables?: object) => ({
  check: { body: { query: text, ...(variables && { variables }) } },
});

test("a mock by field names what the schema lost or changed", async () => {
  const field = { type: "query", field: "user" } as const;
  const project = await open([mockOf(field, { data: { user: ann } })]);
  expect((await project.check("openapi"))["m/ok"]?.result).toBe("same");
  await project.write(file, sdl("id: ID! name: String age: String"));
  expect((await project.check("openapi"))["m/ok"]?.changes).toContainEqual({
    kind: "type",
    path: "data.user.age",
    mock: "number",
    real: "string | null",
  });
  await project.write(file, "type Query { other: Int }");
  expect(await project.check("openapi")).toMatchObject({
    "m/ok": { result: "changed", reason: expect.stringContaining("user") },
  });
  await expect(project.propose({ mock: "m" })).rejects.toThrow(/schema/);
});

test("a mock by name is compared with what its sample query asks", async () => {
  const named = { operation: "GetUser" };
  const text = `query GetUser($yes: Boolean!) {
    me: user(id: 1) { __typename title: name ...F boss @include(if: $yes) { id } }
    being { id ... on Bot { version } ... on Being { id } }
  }
  fragment F on User { age }`;
  const data = {
    me: { __typename: "User", title: "Ann", age: 3, extra: 1 },
    being: { id: "1", version: 2 },
  };
  const project = await open([mockOf(named, { data }, query(text))]);
  const { "m/ok": same } = await project.check("openapi");
  expect(same).toMatchObject({ result: "same" });
  await project.writeMock(
    mockOf(named, { data: { me: { title: "Ann" }, being: null } }, query(text)),
  );
  expect((await project.check("openapi"))["m/ok"]?.changes).toEqual([
    { kind: "added", path: "data.me.__typename", real: "string" },
    { kind: "added", path: "data.me.age", real: "number | null" },
    {
      kind: "added",
      path: "data.me.boss",
      real: "object | null",
      isOptional: true,
    },
  ]);
  const { mock } = await project.propose({ mock: "m" });
  expect(mock.responses.ok?.body).toMatchObject({
    data: { me: { title: "Ann", __typename: "User", age: 1 }, being: null },
  });
  const replaced = await project.propose({ mock: "m", way: "replace" });
  expect(replaced.mock.responses.ok?.body).toMatchObject({
    data: { being: { id: "1" }, me: { title: "string" } },
  });
  await project.write(file, sdl("id: ID! name: String"));
  expect((await project.check("openapi"))["m/ok"]?.reason).toContain("boss");
});

test("without a sample query the names in data are used", async () => {
  const named = { operation: "GetUser" };
  const project = await open([
    mockOf(named, { data: { __typename: "Query", user: { id: 5, old: 1 } } }),
  ]);
  const { "m/ok": known } = await project.check("openapi");
  expect(known?.changes.filter(({ isOptional }) => !isOptional)).toEqual([
    { kind: "type", path: "data.user.id", mock: "number", real: "string" },
    { kind: "removed", path: "data.user.old", mock: "number" },
  ]);
  await project.writeMock(mockOf(named, { data: { me: ann } }));
  expect((await project.check("openapi"))["m/ok"]).toMatchObject({
    result: "unchecked",
    reason: expect.stringContaining("me"),
  });
});

test("an answer of errors, a fault, a status and a text are told apart", async () => {
  const field = { type: "query", field: "user" } as const;
  const errors = [{ message: "no", path: ["user"] }];
  const responses = {
    ok: { body: { errors } },
    both: { body: { data: null, errors, extensions: { a: 1 } } },
    wrong: { body: { errors: [{ code: 1 }] } },
    reset: { fault: "reset" },
    down: { status: 503, body: "x" },
    text: { body: "x" },
    empty: { body: {} },
  };
  const project = await open([mockOf(field, {}, { responses })]);
  const found = await project.check("openapi");
  const results = Object.values(found).map(({ result }) => result);
  expect(results).toEqual([
    "same",
    "same",
    "changed",
    "unchecked",
    "unchecked",
    "changed",
    "changed",
  ]);
});

test("each kind of mock needs its own document", async () => {
  const field = { type: "query", field: "user" } as const;
  const rest = { id: "rest", method: "GET", url: "/a", responses: { ok: {} } };
  const mocks = [mockOf(field, { data: { user: ann } }), rest as MockFile];
  const project = await open(mocks);
  expect(await project.check("openapi")).toMatchObject({
    "m/ok": { result: "same" },
    "rest/ok": {
      result: "unchecked",
      reason: expect.stringContaining("OpenAPI"),
    },
  });
  await project.write("api.json", { openapi: "3.0.3", info: {}, paths: {} });
  await project.write("mockvia.yaml", { name: "shop", openapi: "api.json" });
  expect(await project.check("openapi")).toMatchObject({
    "m/ok": { result: "unchecked", reason: expect.stringContaining("GraphQL") },
    "rest/ok": { result: "changed" },
  });
  await expect(project.propose({ mock: "m" })).rejects.toThrow(/GraphQL/);
});

const text = "query GetUser($id: ID!) { user(id: $id) { id name } }";

test("the real API is asked with the sample query and the matcher's variables", async () => {
  const api = await startApi(({ body }) => {
    const { variables } = JSON.parse(body);
    return variables.id === "gone"
      ? { body: { data: { user: null }, errors: [{ message: "not found" }] } }
      : { body: { data: { user: { id: variables.id, name: "Ann" } } } };
  });
  const user = { data: { user: ann } };
  const mock = mockOf({ type: "query", operation: "GetUser" }, user, {
    ...query(text, { id: "1" }),
    responses: {
      ok: { body: user },
      two: { body: user },
      gone: { body: user },
      failed: { body: { data: { user: null }, errors: [{ message: "x" }] } },
      any: { body: user },
      list: { body: user },
      own: { body: user },
    },
    matchers: [
      ["two", { fields: { "variables.id": "2" } }],
      ["gone", { fields: { "variables.id": "gone" } }],
      [
        "failed",
        {
          fields: { "variables.id": "gone", "variables.x": { exists: false } },
        },
      ],
      ["any", { fields: { "variables.id": { regex: "9.*" } } }],
      ["list", { fields: { "variables.ids[*]": 1, "variables.ids[0]": 2 } }],
      ["own", { fields: { "variables.id": { regex: "9.*" } } }],
    ].map(([id, body]) => ({
      id,
      body,
      response: id,
      ...(id === "own" && query(text, { id: "99" })),
    })),
  });
  const project = await openProject([mock], { proxy: { target: api.target } });
  const found = await project.check("live");
  expect(found).toMatchObject({
    "m/ok": { result: "same" },
    "m/two": { result: "same" },
    "m/gone": {
      result: "unchecked",
      reason: expect.stringContaining("not found"),
    },
    "m/failed": { result: "same" },
    "m/any": {
      result: "unchecked",
      reason: expect.stringContaining("variables.id"),
    },
    "m/list": { result: "unchecked" },
    "m/own": { result: "same" },
  });
  expect(JSON.parse(api.asked[1]?.body ?? "")).toEqual({
    operationName: "GetUser",
    query: text,
    variables: { id: "2" },
  });
});

test("only queries are sent without asking", async () => {
  const api = await startApi(() => ({ body: { data: { user: { id: "1" } } } }));
  const body = { data: { user: { id: "1" } } };
  const project = await openProject(
    [
      mockOf({ type: "query" }, body, {
        id: "read",
        ...query("{ user { id } }"),
      }),
      mockOf({ type: "mutation" }, body, {
        id: "write",
        ...query("mutation { a }"),
      }),
      mockOf({ type: "query" }, body, { id: "blank" }),
    ],
    { proxy: { target: api.target } },
  );
  await checkUnasked(await project.load(), "live", AbortSignal.timeout(5000));
  expect(api.asked).toHaveLength(1);
  const found = await project.check("live");
  expect(found["write/ok"]?.result).toBe("unchecked");
  expect(found["blank/ok"]?.reason).toContain("query");
});
