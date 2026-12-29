import type { LogEntry } from "@mockvia/engine";
import { type MockFile, parseMock } from "@mockvia/schema";
import { expect, test } from "vitest";
import {
  matcherOf,
  mockOf,
  newGraphqlMock,
  requestOf,
  sampleRequest,
  sentRequest,
  templatesOf,
  testRequestOf,
  withResponse,
} from "../src/model/changes.js";
import { isUnsaved, mockDraft, mockFile } from "../src/model/draft.js";
import {
  bodyOfTest,
  graphqlFile,
  queryFor,
  settingsOfSent,
  variablesIn,
} from "../src/model/graphql.js";
import { templateNamesOf } from "../src/model/suggestions.js";

const file: MockFile = {
  schemaVersion: 2,
  id: "get-user",
  method: "POST",
  url: "/api",
  graphql: { type: "query", operation: "GetUser" },
  default: "ok",
  responses: {
    ok: { body: { data: { user: { id: "1", tags: [{ name: "a" }], x: {} } } } },
    other: { body: { data: null } },
  },
  matchers: [
    {
      id: "one",
      body: { fields: { "variables.id": 1, operationName: "GetUser" } },
      off: { fields: { "variables.old": 2 } },
      notes: { fields: { "variables.id": "note" } },
      groups: [
        {
          any: [
            { body: "variables.a", is: 1 },
            {
              all: [
                { body: "extensions.b", is: 2 },
                { query: "q", is: "3" },
              ],
            },
          ],
        },
      ],
      response: "ok",
    },
    { id: "all", body: { regex: "x" }, response: "other" },
  ],
};

test("a GraphQL mock is edited by variable name and saved as it was", () => {
  const draft = mockDraft(file);
  expect(isUnsaved(draft)).toBe(false);
  expect(mockFile(draft)).toEqual(file);
  const [matcher] = draft.matchers;
  expect(matcher?.fields.map(({ name }) => name)).toEqual([
    "id",
    "$request.operationName",
    "old",
  ]);
  expect(templateNamesOf(draft, [])).toEqual(
    expect.arrayContaining(["body.variables.id", "body.variables.a"]),
  );
});

test("a new GraphQL mock follows the URL of the others and has templates", () => {
  const draft = newGraphqlMock([file], []);
  expect(draft).toMatchObject({ id: "query", url: "/api", autoId: true });
  expect(newGraphqlMock([], []).url).toBe("/graphql");
  for (const [name, template] of templatesOf(draft)) {
    const mock = mockFile(withResponse(draft, name, template).draft);
    expect(parseMock("query.yaml", JSON.stringify(mock)).warnings).toEqual([]);
  }
  const plain = mockDraft({ ...file, graphql: undefined } as MockFile);
  expect(templatesOf(plain).map(([name]) => name)).toContain("not-found");
});

test("the sample request asks for what the mock answers", () => {
  const draft = mockDraft(file);
  const [one, all] = draft.matchers;
  const { graphql, ...request } = sampleRequest(draft, one);
  expect(request).toMatchObject({ method: "POST", url: "/api", body: "" });
  expect(graphql?.query).toBe(
    "query GetUser {\n  user {\n    id\n    tags {\n      name\n    }\n    x { __typename }\n  }\n}",
  );
  expect(JSON.parse(graphql?.variables ?? "")).toEqual({ id: 1, a: 1 });
  expect(sampleRequest(draft, all).graphql?.query).toBe(
    "query GetUser { __typename }",
  );
  const query = "query A { a } query GetUser($id: ID) { user(id: $id) { id } }";
  const check = { body: { query, variables: { id: 5, b: 6 } } };
  const saved = sampleRequest({ ...draft, check }, one);
  expect(JSON.parse(sentRequest(saved).body)).toEqual({
    query,
    operationName: "GetUser",
    variables: { id: 1, a: 1, b: 6 },
  });
});

test("a query is written from the fields of the response", () => {
  const byField = { kind: "any", operation: "", field: "user" } as const;
  const rows = { $repeat: 2, item: { id: 1, "no-name": 2 } };
  const body = JSON.stringify({ data: { list: rows } });
  expect(queryFor(byField, body)).toBe(
    "query {\n  list {\n    id\n  }\n  user\n}",
  );
  expect(queryFor({ ...byField, kind: "mutation" }, "no")).toBe(
    "mutation {\n  user\n}",
  );
  expect(graphqlFile(byField)).toEqual({ field: "user" });
});

test("wrong variables are told and not sent", () => {
  expect(variablesIn(" ")).toEqual({});
  expect(variablesIn("{")).toBeUndefined();
  expect(variablesIn("1")).toBeUndefined();
  const test = { query: " ", operationName: "GetUser", variables: "{" };
  expect(bodyOfTest(test)).toEqual({ operationName: "GetUser", variables: {} });
});

const query = "query GetUser($id: ID!) { user(id: $id) { id } }";
const logged = (sent: object, more: Partial<LogEntry> = {}) =>
  requestOf({
    method: "POST",
    url: "/graphql",
    headers: [{ name: "Content-Type", value: "application/json" }],
    body: { text: JSON.stringify(sent), size: 1, truncated: false },
    ...more,
  } as LogEntry);

test("a logged operation becomes a mock with its variables as a matcher", () => {
  const request = logged({ query, variables: { id: "7" } });
  expect(mockFile(mockOf(request, []))).toEqual({
    schemaVersion: 2,
    id: "query-get-user",
    method: "POST",
    url: "/graphql",
    graphql: { type: "query", operation: "GetUser" },
    default: "ok",
    responses: { ok: { status: 200, body: { data: {} } } },
    matchers: [
      {
        id: "matcher-1",
        body: { fields: { "variables.id": "7" } },
        response: "ok",
      },
    ],
    check: { body: { query } },
  });
  const params = new URLSearchParams({ query: "{ me { id } }" });
  const read = logged({}, { method: "GET", url: `/graphql?${params}` });
  expect(mockFile(mockOf(read, []))).toMatchObject({
    method: "POST",
    url: "/graphql",
    graphql: { type: "query", field: "me" },
  });
  expect(testRequestOf(read)).toMatchObject({
    method: "POST",
    url: "/graphql",
    graphql: { query: "{ me { id } }", variables: "{}" },
  });
  expect(testRequestOf(request, "rest").graphql).toBeUndefined();
  expect(matcherOf(read, "m", "graphql").query).toEqual([]);
  const persisted = { operationName: "GetUser", variables: {} };
  expect(mockOf(logged(persisted), []).check).toBeUndefined();
  const live = logged({ query: "subscription { a }" });
  expect(mockOf(live, []).graphql).toBeUndefined();
  const none = { call: { variables: {}, isPersisted: true } };
  expect(settingsOfSent({ ...none, operation: { fields: [] } })).toEqual({
    kind: "any",
    operation: "",
    field: "",
  });
});
