import { join } from "node:path";
import { fragmentsIn } from "@mockvia/schema";
import {
  buildSchema,
  graphqlSync,
  introspectionFromSchema,
  parse,
  validate,
} from "graphql";
import { expect, test } from "vitest";
import {
  anyShape,
  fixedShape,
  openGraphql,
  outputShape,
  readImport,
} from "../src/index.js";
import { filesIn } from "./files.js";

export const shop = `
"""The shop"""
schema { query: Query, mutation: Mutation, subscription: Events }
scalar DateTime
scalar JSON
scalar Money
scalar Slug
enum Role { ADMIN MEMBER }
interface Node { id: ID! }
union Found = User | Order
type User implements Node @key(fields: "id") {
  id: ID!
  name: String
  role: Role!
  joined: DateTime
  settings: JSON
  orders(first: Int): [Order!]!
  best: Order!
  boss: User
  greeting(lang: String!): String
}
type Order implements Node { id: ID!, total: Float!, count: Int, paid: Boolean, price: Money, slug: Slug, buyer: User!, tags: [String] }
input Item { sku: ID!, amount: Int! = 1, note: String }
input OrderInput { items: [Item!]!, coupon: String }
input Way @oneOf { byId: ID, byName: String }
type Query {
  "Reads one user"
  user(id: ID!): User
  users(first: Int): [User!]!
  node(id: ID!): Node
  search(text: String!, way: Way!): [Found]
  now: DateTime!
  "คำสั่งซื้อ"
  latestOrder: Order
}
type Mutation { createOrder(input: OrderInput!, at: DateTime): Order! clear: Boolean }
type Events { orderAdded: Order }
`;

const read = async (
  content: unknown,
  name = "schema.graphql",
  options = {},
) => {
  const folder = await filesIn({ [name]: content });
  return readImport(join(folder, name), { mocks: [], ...options });
};

test("a schema gives every query and mutation, with answers of the right types", async () => {
  const preview = await read(shop);
  expect(preview).toMatchObject({
    kind: "graphql",
    title: "schema.graphql",
    basePath: "",
    har: null,
    graphql: { url: "/graphql" },
  });
  expect(preview.problems).toEqual([
    {
      place: "subscription orderAdded",
      message: "ยังไม่รองรับ subscription ของ GraphQL",
    },
  ]);
  expect(preview.mocks.map(({ mock }) => mock.id)).toEqual([
    "query-user",
    "query-users",
    "query-node",
    "query-search",
    "query-now",
    "query-latest-order",
    "mutation-create-order",
    "mutation-clear",
  ]);
  const schema = buildSchema(shop, { assumeValidSDL: true });
  for (const { mock } of preview.mocks) {
    const { query, variables } = (mock.check as { body: object }).body as {
      query: string;
      variables?: Record<string, unknown>;
    };
    expect(validate(schema, parse(query))).toEqual([]);
    const { body } = mock.responses.ok as { body: { data: object } };
    const result = graphqlSync({
      schema,
      source: query,
      rootValue: body.data,
      variableValues: variables ?? null,
    });
    expect(result.errors).toBeUndefined();
    expect(JSON.stringify(result.data)).not.toContain(":null");
  }
});

test("a mock is chosen by its field and can be tried at once", async () => {
  const { mocks } = await read(shop);
  const user = mocks[0]?.mock;
  expect(user).toMatchObject({
    method: "POST",
    url: "/graphql",
    graphql: { type: "query", field: "user" },
    default: "ok",
    responses: {
      ok: {
        label: { en: "Reads one user" },
        body: {
          data: { user: { __typename: "User", id: "1", role: "ADMIN" } },
        },
      },
    },
    check: { body: { variables: { id: "1" } } },
  });
  expect(mocks[5]?.mock.responses.ok?.label).toEqual({ th: "คำสั่งซื้อ" });
  expect(mocks[6]?.mock.check?.body).toMatchObject({
    variables: { input: { items: [{ sku: "1" }] } },
  });
});

test("an introspection result gives the same mocks", async () => {
  const introspection = introspectionFromSchema(
    buildSchema(shop, { assumeValidSDL: true }),
  );
  const expected = (await read(shop)).mocks.map(({ mock }) => mock.id);
  for (const content of [introspection, { data: introspection }]) {
    const { mocks, kind } = await read(content, "schema.json");
    expect(kind).toBe("graphql");
    expect(mocks.map(({ mock }) => mock.id)).toEqual(expected);
  }
});

test("reading again replaces the mocks of the same operations", async () => {
  const first = await read(shop, "shop.txt", { graphql: { url: "/api" } });
  expect(first.graphql).toEqual({ url: "/api" });
  const known = first.mocks.map(({ mock }) => mock);
  const again = await read(shop, "shop.txt", {
    mocks: known,
    graphql: { url: "/api" },
  });
  expect(again.mocks.every(({ replaces }) => replaces !== null)).toBe(true);
  const elsewhere = await read(shop, "shop.txt", { mocks: known });
  expect(elsewhere.mocks[0]).toMatchObject({
    replaces: null,
    mock: { id: "query-user-2" },
  });
});

test("a large schema stays small, and an empty type has no answer", async () => {
  const names = Array.from({ length: 60 }, (_, index) => `T${index}`);
  const types = names.map(
    (name) =>
      `type ${name} { id: ID! ${names.map((other) => `to${other}: ${other}!`).join(" ")} }`,
  );
  const sdl = `interface Empty { id: ID }\n${types.join("\n")}\ntype Query { big: T0 none: Empty }`;
  const { mocks } = await read(sdl);
  expect(JSON.stringify(mocks[0]?.mock).length).toBeLessThan(60_000);
  expect(mocks[1]?.mock.responses.ok?.body).toEqual({ data: { none: null } });
});

test.each([
  ["type Query {\n  user: Missing\n}", /Missing/],
  ["type Query {\n  user: \n}", /schema\.graphql:3:1/],
  ["type User { id: ID }", /Query/],
])("a broken schema says why", async (text, reason) => {
  await expect(read(text)).rejects.toThrow(reason);
});

test("only a schema opens as a schema", async () => {
  const folder = await filesIn({
    "a.json": { openapi: "3.0.0" },
    "b.graphql": shop,
  });
  await expect(openGraphql(join(folder, "a.json"))).rejects.toThrow(/SDL/);
  const schema = await openGraphql(join(folder, "b.graphql"));
  expect(schema.getQueryType()?.name).toBe("Query");
});

test("a shape without a selection has every field as optional", () => {
  const schema = buildSchema(shop, { assumeValidSDL: true });
  const type = schema.getQueryType()?.getFields().search?.type;
  const [list] = type ? outputShape(schema, type).variants() : [];
  const kinds = list?.items?.variants().map(({ fields }) => fields.has("id"));
  expect(kinds).toEqual([true, true]);
});

test("a shape with a selection has the asked fields under their own names", () => {
  const schema = buildSchema(shop, { assumeValidSDL: true });
  const read = (query: string) => {
    const document = parse(query);
    const [definition] = document.definitions;
    const root = schema.getQueryType();
    if (definition?.kind !== "OperationDefinition" || !root) throw new Error();
    const { selectionSet } = definition;
    const node = { kind: "Field", name: definition.name, selectionSet };
    return outputShape(schema, root, {
      nodes: [node] as never,
      fragments: fragmentsIn(document),
    });
  };
  const shape = read(`query A($b: Boolean!) {
    who: user(id: 1) { ...U id role orders { id } boss { gone } ... on Order { total } }
    search(text: "a", way: { byId: 1 }) { __typename ... on Node { id } }
    now @skip(if: $b)
  }
  fragment U on User { title: name }`);
  expect(shape.sample()).toEqual({
    who: {
      title: "string",
      id: "1",
      role: "ADMIN",
      orders: [{ id: "1" }],
      boss: {},
    },
    search: [{ __typename: "User", id: "1" }],
    now: "2026-01-01T00:00:00Z",
  });
  const fields = shape.variants()[0]?.fields;
  expect(fields?.get("who")?.isRequired).toBe(true);
  expect(fields?.get("now")?.isRequired).toBe(false);
  const scalar = fields?.get("now")?.shape.variants();
  expect(scalar).toMatchObject([{ kinds: undefined, isNullable: false }]);
  const user = fields?.get("who")?.shape.variants();
  expect(user).toMatchObject([{ isNullable: true }]);
  const role = user?.[0]?.fields.get("role")?.shape.variants();
  expect(role).toMatchObject([
    { kinds: new Set(["string"]), isNullable: false },
  ]);
  expect(anyShape.sample()).toBeNull();
  expect(fixedShape("string", "a").sample()).toBe("a");
});

test("an interface without types has nothing to show", () => {
  const schema = buildSchema(
    "interface None { id: ID } type Query { a: None }",
  );
  const type = schema.getQueryType()?.getFields().a?.type;
  if (!type) throw new Error();
  const selected = { nodes: [], fragments: new Map() };
  expect(outputShape(schema, type, selected).sample()).toBeNull();
});
