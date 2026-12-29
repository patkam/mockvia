import { expect, test } from "vitest";
import {
  askedAnswer,
  endpointId,
  endpointText,
  type ReadGraphql,
  readGraphql,
} from "../src/index.js";

const user = {
  __typename: "User",
  id: 1,
  name: "Som",
  tags: ["a"],
  friends: [
    { id: 2, name: "Ann" },
    { id: 3, name: "Bo" },
  ],
  shown: "written alias",
};

function ask(query: string, data: unknown = { user }, variables = {}) {
  const read = readGraphql({ query, variables }) as ReadGraphql;
  const { body, missing } = askedAnswer(read, { data });
  return { data: (body as { data: unknown }).data, missing };
}

test("only the fields that the query asks for are kept", () => {
  expect(
    ask("query { me: user { name tags friends { id } shown: name } }"),
  ).toEqual({
    data: {
      me: {
        name: "Som",
        tags: ["a"],
        friends: [{ id: 2 }, { id: 3 }],
        shown: "written alias",
      },
    },
    missing: [],
  });
});

test("the root type name is filled, and a field without a value is named", () => {
  expect(ask("mutation { __typename user { id email } }")).toEqual({
    data: { __typename: "Mutation", user: { id: 1 } },
    missing: ["user.email"],
  });
});

test("fragments of another type are not missing", () => {
  const query = `
    query { user { ...Own ... on Admin { level } } }
    fragment Own on User { id phone }
  `;
  expect(ask(query)).toEqual({
    data: { user: { id: 1 } },
    missing: ["user.phone"],
  });
});

test("@skip and @include follow the variables", () => {
  const query = `query ($on: Boolean, $off: Boolean) {
    user {
      id @skip(if: true)
      name @include(if: $on)
      tags @include(if: $off)
      phone @include(if: $unknown)
      shown @cached
    }
  }`;
  expect(ask(query, { user }, { on: true, off: false })).toEqual({
    data: { user: { name: "Som", shown: "written alias" } },
    missing: [],
  });
});

test("null, repeated lists and text in place of an object are kept", () => {
  const query = "{ a { id } b { id } c { id } }";
  const c = { $repeat: 2, item: { id: 1, name: "x" } };
  expect(ask(query, { a: null, b: "{{state.user}}", c }).data).toEqual({
    a: null,
    b: "{{state.user}}",
    c: { $repeat: 2, item: { id: 1 } },
  });
});

test("an answer that cannot be shaped is left as written", () => {
  const byName = readGraphql({
    operationName: "A",
    variables: {},
  }) as ReadGraphql;
  const body = { data: { user } };
  expect(askedAnswer(byName, body)).toEqual({ body, missing: [] });
  const asked = readGraphql({ query: "{ user { id } }" }) as ReadGraphql;
  const failed = { data: null, errors: [{ message: "no" }] };
  expect(askedAnswer(asked, failed)).toEqual({ body: failed, missing: [] });
});

test("an endpoint is named by its method or its operation", () => {
  const rest = { method: "GET", url: "/users/:id" } as const;
  expect([endpointText(rest), endpointId(rest)]).toEqual([
    "GET /users/:id",
    "get-users-id",
  ]);
  const regex = { method: "GET", url: { regex: "^/a" } } as const;
  expect(endpointText(regex)).toBe("GET ^/a");
  const graphql = {
    method: "POST",
    url: "/graphql",
    graphql: { type: "query", operation: "GetUser" },
  } as const;
  expect([endpointText(graphql), endpointId(graphql)]).toEqual([
    "query GetUser /graphql",
    "query-get-user",
  ]);
});
