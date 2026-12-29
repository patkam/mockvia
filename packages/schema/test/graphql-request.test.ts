import { expect, test } from "vitest";
import {
  endpointKey,
  graphqlBodyInQuery,
  graphqlMatches,
  graphqlName,
  MockviaError,
  operationText,
  parseMock,
  readGraphql,
  withVersion,
} from "../src/index.js";

const operationOf = (query: string, operationName?: string) =>
  readGraphql({ query, operationName })?.operation;

test.each([
  ["query GetUser { user { id } }", undefined, "query", "GetUser", ["user"]],
  [
    "{ me { id } orders { id } }",
    undefined,
    "query",
    undefined,
    ["me", "orders"],
  ],
  ["mutation M { a: addItem }", undefined, "mutation", "M", ["addItem"]],
  ["query A { a } query B { b }", "B", "query", "B", ["b"]],
  ["query A { a } query B { b }", undefined, undefined, undefined, []],
  ["query A { a }", "Other", undefined, "Other", []],
  [
    "query A { ...F ... on Query { b } ...Gone } fragment F on Query { a ...F }",
    undefined,
    "query",
    "A",
    ["a", "b"],
  ],
])("%s asks for its operation", (query, wanted, type, name, fields) => {
  expect(operationOf(query, wanted)).toEqual({
    ...(type && { type }),
    ...(name && { name }),
    fields,
  });
});

test.each([
  [undefined],
  [["a"]],
  [{ query: "shoes" }],
  [{ query: 1 }],
  [{ operationName: "A" }],
  [{ extensions: { other: 1 } }],
])("%j is not a GraphQL request", (body) => {
  expect(readGraphql(body)).toBeUndefined();
});

test("a stored query is known by its name only", () => {
  const extensions = { persistedQuery: { version: 1, sha256Hash: "x" } };
  expect(readGraphql({ operationName: "A", extensions })).toEqual({
    call: { operationName: "A", variables: {}, isPersisted: true, hash: "x" },
    operation: { name: "A", fields: [] },
  });
  expect(
    readGraphql({ operationName: "A", variables: {} })?.operation.name,
  ).toBe("A");
});

test("a GET request carries the same parts in its query string", () => {
  const read = (values: Record<string, string>) =>
    graphqlBodyInQuery((name) => values[name]);
  expect(
    read({
      query: "{ a }",
      operationName: "A",
      variables: '{"id":1}',
      extensions: "{}",
    }),
  ).toEqual({
    query: "{ a }",
    operationName: "A",
    variables: { id: 1 },
    extensions: {},
  });
  expect(read({ query: "{ a }", variables: "x" })).toEqual({ query: "{ a }" });
  expect(read({ page: "1" })).toBeUndefined();
  expect(read({ extensions: "{}" })).toEqual({ extensions: {} });
});

test("a mock chooses by type, name and top field", () => {
  const sent = { type: "query", name: "GetUser", fields: ["user"] } as const;
  const matches = (wanted: Parameters<typeof graphqlMatches>[0]) =>
    graphqlMatches(wanted, { ...sent, fields: [...sent.fields] });
  expect(matches({})).toBe(true);
  expect(matches({ type: "query", operation: "GetUser" })).toBe(true);
  expect(matches({ field: "user" })).toBe(true);
  expect(matches({ type: "mutation" })).toBe(false);
  expect(matches({ operation: "Other" })).toBe(false);
  expect(matches({ field: "orders" })).toBe(false);
});

test("operations have readable names", () => {
  expect(graphqlName({ type: "query", operation: "A" })).toBe("query A");
  expect(graphqlName({ field: "user" })).toBe("{ user }");
  expect(graphqlName({})).toBe("GraphQL");
  expect(operationText({ type: "query", fields: ["a", "b"] })).toBe(
    "query { a b }",
  );
  expect(operationText({ name: "A", fields: [] })).toBe("A");
  expect(operationText({ fields: [] })).toBe("GraphQL");
});

const text = (rest: string) => `id: m\nurl: /graphql\n${rest}`;

test("GraphQL mocks on one URL are different endpoints of a newer file", () => {
  const { mock } = parseMock(
    "m.yaml",
    text("method: POST\ngraphql: { operation: A }\nresponses: {}"),
  );
  const other = { ...mock, graphql: { operation: "B" } };
  expect(endpointKey(mock)).not.toBe(endpointKey(other));
  expect(withVersion(mock).schemaVersion).toBe(2);
});

test("a GraphQL mock is a POST without a resource", () => {
  const read = () =>
    parseMock(
      "m.yaml",
      text("method: GET\ngraphql: {}\nresponses: { ok: { resource: db } }"),
    );
  expect(read).toThrow(MockviaError);
  expect(read).toThrow(/POST/);
});

test("operation names follow GraphQL", () => {
  expect(() =>
    parseMock(
      "m.yaml",
      text("method: POST\ngraphql: { operation: 1-a }\nresponses: {}"),
    ),
  ).toThrow(/GetUser/);
});
