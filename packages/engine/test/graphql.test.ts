import { expect, test } from "vitest";
import { engineOf, get, post } from "./project.js";

const graphql = (id: string, settings: string, rest: string) => `
id: ${id}
method: POST
url: /graphql
graphql: { ${settings} }
default: ok
${rest}
`;

const user = graphql(
  "get-user",
  "type: query, operation: GetUser",
  `
responses:
  ok: { body: { data: { user: { __typename: User, id: "{{body.variables.id}}", name: Som, role: admin } } } }
  vip: { body: { data: { user: { id: "1", name: VIP } } } }
  denied: { body: { data: null, errors: [{ message: no access }] } }
matchers:
  - id: vip
    body: { fields: { variables.id: 7 } }
    response: vip
  - id: denied
    body: { fields: { variables.id: { regex: "x.*" } } }
    response: denied`,
);

const orders = graphql(
  "orders",
  "field: orders",
  "responses: { ok: { body: { data: { orders: [{ id: 1, total: 5 }, { id: 2, total: 6 }] } } } }",
);

const engine = () => engineOf([orders, user]);

const send = (
  query: string,
  variables: object = {},
  to: ReturnType<typeof engineOf> = engine(),
) => {
  const reply = to.preview(post("/graphql", { query, variables }));
  return { ...reply, json: JSON.parse(reply.body as string) };
};

const getUser = "query GetUser($id: ID!) { user(id: $id) { id name } }";

test("operations on one URL get their own answers", () => {
  const found = send(getUser, { id: 5 });
  expect(found.match).toMatchObject({
    mock: "get-user",
    outcome: "default",
    graphql: { type: "query", name: "GetUser", fields: ["user"] },
  });
  expect(found.json).toEqual({ data: { user: { id: 5, name: "Som" } } });
  expect(send("query Any { orders { id } }").json).toEqual({
    data: { orders: [{ id: 1 }, { id: 2 }] },
  });
});

test("matchers read the variables", () => {
  expect(send(getUser, { id: 7 }).match.matcher).toBe("vip");
  const denied = send(getUser, { id: "x1" });
  expect(denied.status).toBe(200);
  expect(denied.json).toEqual({
    data: null,
    errors: [{ message: "no access" }],
  });
});

test("a GET request works like a POST", () => {
  const search = new URLSearchParams({
    query: getUser,
    variables: '{"id":7}',
  });
  const reply = engine().preview(get(`/graphql?${search}`));
  expect(reply.match.matcher).toBe("vip");
  const other = new URLSearchParams({ query: getUser, variables: '{"id":3}' });
  expect(engine().preview(get(`/graphql?${other}`)).body).toContain('"id":3');
});

test("the answer holds only what the query asks, under its own names", () => {
  const { json, warnings } = send(
    `query GetUser($yes: Boolean!, $unset: Boolean) {
      __typename
      me: user {
        __typename
        ...Names
        ... on User { role }
        ... on Bot { version name }
        id @skip(if: $yes)
        email @include(if: false)
        phone @include(if: $unset)
      }
    }
    fragment Names on User { title: name }`,
    { id: 1, yes: true },
  );
  expect(json.data).toEqual({
    __typename: "Query",
    me: { __typename: "User", title: "Som", role: "admin", name: "Som" },
  });
  expect(warnings).toEqual([]);
});

test("asked fields that the response lacks are told", () => {
  const { json, warnings } = send("query GetUser { user { id email { a } } }");
  expect(json.data.user).toEqual({ id: "" });
  expect(warnings).toContain("data ไม่มี field ที่ query ขอ: user.email");
});

test("a written alias wins over the field name, and scalars stay as they are", () => {
  const custom = graphql(
    "a",
    "",
    "responses: { ok: { body: { data: { first: 1, item: { deep: { any: 1 } }, nothing: null } } } }",
  );
  const { json } = send(
    "{ first: item { x } item { deep } nothing { a } }",
    {},
    engineOf([custom]),
  );
  expect(json.data).toEqual({
    first: 1,
    item: { deep: { any: 1 } },
    nothing: null,
  });
});

test("a named mock is tried before a field, any operation, and REST", () => {
  const body = (id: string) => `responses: { ok: { body: { from: ${id} } } }`;
  const all = engineOf([
    "id: rest\nmethod: POST\nurl: /graphql\ndefault: ok\nresponses: { ok: {} }",
    graphql("any", "", body("any")),
    graphql("field", "field: a", body("field")),
    graphql("named", "operation: A", body("named")),
  ]);
  const chosen = (query: string) => send(query, {}, all).match.mock;
  expect(chosen("query A { a }")).toBe("named");
  expect(chosen("query B { a }")).toBe("field");
  expect(chosen("mutation C { c }")).toBe("any");
  expect(all.match(post("/graphql", { query: "shoes" })).mock).toBe("rest");
});

test("an unknown operation is named in the answer", () => {
  const { status, json, match } = send("mutation Pay { pay }");
  expect(status).toBe(404);
  expect(json.error).toMatchObject({
    code: "MOCK_NOT_FOUND",
    graphql: { type: "mutation", name: "Pay" },
  });
  expect(json.error.message).toContain("mutation Pay");
  expect(match.outcome).toBe("no-mock");
  expect(engine().preview(post("/other", { query: "{ a }" })).body).toContain(
    "POST /other",
  );
});

test("an unknown stored query is asked for in full", () => {
  const extensions = { persistedQuery: { version: 1, sha256Hash: "x" } };
  const reply = (operationName: string, url = "/graphql") =>
    engine().preview(post(url, { operationName, extensions }));
  expect(reply("Pay").body).toContain("PERSISTED_QUERY_NOT_FOUND");
  expect(reply("Pay").status).toBe(200);
  expect(reply("Pay", "/other").status).toBe(404);
  expect(JSON.parse(reply("GetUser").body as string).data.user.role).toBe(
    "admin",
  );
});

test("the log and coverage name the operation", () => {
  const counted = engine();
  counted.handle(post("/graphql", { query: getUser }));
  const { mocks } = counted.shared.coverage;
  expect(mocks.find(({ mock }) => mock === "get-user")).toMatchObject({
    graphql: { type: "query", operation: "GetUser" },
    wires: expect.arrayContaining([
      { matcher: null, response: "ok", count: 1 },
    ]),
  });
});

test("a stored query is asked for once, then known by its hash", () => {
  const counted = engine();
  const extensions = { persistedQuery: { version: 1, sha256Hash: "h1" } };
  const alone = post("/graphql", { operationName: "GetUser", extensions });
  const asked = counted.handle(alone);
  expect(asked.body).toContain("PERSISTED_QUERY_NOT_FOUND");
  expect(asked).toMatchObject({
    match: { outcome: "no-mock", graphql: { name: "GetUser" } },
    warnings: [expect.stringContaining("hash")],
  });
  const query = "query GetUser { who: user { role } }";
  const known = { data: { who: { role: "admin" } } };
  const answerOf = (request: ReturnType<typeof get>) =>
    JSON.parse(counted.handle(request).body as string);
  expect(answerOf(post("/graphql", { query, extensions }))).toEqual(known);
  expect(answerOf(alone)).toEqual(known);
  const params = new URLSearchParams({
    extensions: JSON.stringify(extensions),
  });
  expect(answerOf({ method: "GET", url: `/graphql?${params}` })).toEqual(known);

  const other = {
    operationName: "GetUser",
    extensions: { persistedQuery: { sha256Hash: "h2" } },
  };
  expect(answerOf(post("/graphql", other)).errors).toHaveLength(1);
  expect(answerOf(post("/graphql", other)).data.user.role).toBe("admin");
  expect(counted.handle(post("/other", other)).status).toBe(404);
  for (let index = 0; index < 1001; index += 1) {
    const persistedQuery = { sha256Hash: `many-${index}` };
    counted.handle(post("/graphql", { query, extensions: { persistedQuery } }));
  }
  expect(answerOf(alone).data.user.role).toBe("admin");
});
