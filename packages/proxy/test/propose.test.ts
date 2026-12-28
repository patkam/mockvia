import { gzipSync } from "node:zlib";
import { type MockFile, parseMock } from "@mockvia/schema";
import { expect, test } from "vitest";
import {
  type HeaderPairs,
  mostRecordedBytes,
  proposeMocks,
  Recorder,
} from "../src/index.js";

interface Sample {
  method?: string;
  url: string;
  type?: string;
  sent?: string | object;
  status?: number;
  headers?: HeaderPairs;
  body?: string | object | Uint8Array;
  mock?: string;
}

const json: HeaderPairs = [["Content-Type", "application/json"]];

async function record(...samples: Sample[]) {
  const recorder = new Recorder();
  for (const sample of samples) {
    const { sent = "", body = "" } = sample;
    await recorder.add({
      method: sample.method ?? "GET",
      url: sample.url,
      requestType: sample.type ?? "application/json",
      requestBody: Buffer.from(
        typeof sent === "string" ? sent : JSON.stringify(sent),
      ),
      status: sample.status ?? 200,
      headers: sample.headers ?? json,
      body:
        body instanceof Uint8Array
          ? body
          : Buffer.from(typeof body === "string" ? body : JSON.stringify(body)),
      mock: sample.mock,
    });
  }
  return recorder;
}

async function propose(
  samples: Sample[],
  {
    mocks = [] as MockFile[],
    merge = [] as string[],
    keepSecrets = [] as string[],
  } = {},
) {
  const { exchanges } = await record(...samples);
  const proposal = proposeMocks(exchanges, mocks, { merge, keepSecrets });
  for (const { mock } of proposal.mocks) {
    const text = JSON.stringify(mock);
    expect(parseMock(`${mock.id}.yaml`, text).warnings).toEqual([]);
  }
  return proposal;
}

const only = async (...args: Parameters<typeof propose>) => {
  const { mocks } = await propose(...args);
  expect(mocks).toHaveLength(1);
  return mocks[0] as (typeof mocks)[number];
};

test("one answer becomes a mock with a default and no conditions", async () => {
  const { mock, isNew, paths } = await only([
    {
      url: "/api/users?page=1",
      headers: [
        ...json,
        ["Date", "now"],
        ["Set-Cookie", "sid=1"],
        ["X-Total", "2"],
        ["Link", "a"],
        ["link", "b"],
        ["X-Bad", "ก"],
      ],
      body: [{ id: 1 }],
    },
  ]);
  expect({ isNew, paths }).toEqual({ isNew: true, paths: ["/api/users"] });
  expect(mock).toEqual({
    id: "get-api-users",
    method: "GET",
    url: "/api/users",
    default: "ok",
    responses: {
      ok: {
        status: 200,
        headers: { "X-Total": "2", Link: ["a", "b"] },
        body: [{ id: 1 }],
      },
    },
    check: { url: "/api/users?page=1" },
  });
});

test("different answers get a matcher from what differs in the request", async () => {
  const { mock } = await only([
    { url: "/s?lang=th&name=a", body: { hit: "a" } },
    { url: "/s?lang=th&name=b&name=c", body: { hit: "b" } },
    { url: "/s?lang=th", status: 400, body: { error: "name" } },
  ]);
  expect(mock.default).toBe("ok");
  expect(mock.matchers).toEqual([
    { id: "matcher-1", query: { name: "a" }, response: "ok" },
    { id: "matcher-2", query: { name: "b" }, response: "ok-2" },
    {
      id: "matcher-3",
      query: { name: { exists: false } },
      response: "bad-request",
    },
  ]);
});

test("fields of JSON and form bodies tell requests apart", async () => {
  const { mock } = await only([
    { method: "POST", url: "/f", sent: { user: "a", n: 1 }, body: { r: 1 } },
    {
      method: "POST",
      url: "/f",
      sent: { user: { name: "b" }, n: 1, "x.y": 1 },
      body: { r: 2 },
    },
  ]);
  expect(mock.matchers).toEqual([
    {
      id: "matcher-1",
      body: { fields: { user: "a", "user.name": { exists: false } } },
      response: "ok",
    },
    {
      id: "matcher-2",
      body: { fields: { "user.name": "b" } },
      response: "ok-2",
    },
  ]);
  const type = "application/x-www-form-urlencoded";
  const form = await only([
    { method: "POST", url: "/f", type, sent: "a=1", body: { r: 1 } },
    { method: "POST", url: "/f", type, sent: "a=2", body: { r: 2 } },
  ]);
  expect(form.mock.matchers?.map(({ body }) => body)).toEqual([
    { fields: { a: "1" } },
    { fields: { a: "2" } },
  ]);
});

test("the latest success answers, and other statuses are kept", async () => {
  const { mock, added } = await only([
    { url: "/a", body: { n: 1 } },
    { url: "/a", body: { n: 2 } },
    { url: "/a", status: 500, headers: [["Content-Type", "text/html"]] },
  ]);
  expect(mock.default).toBe("ok");
  expect(mock.matchers).toBeUndefined();
  expect(mock.responses.ok?.body).toEqual({ n: 2 });
  expect(added).toEqual(["ok", "internal-server-error"]);
});

test("the same answer to different requests is kept once", async () => {
  const { mock } = await only([
    { url: "/a?t=1", body: { n: 1 } },
    { url: "/a?t=2", body: { n: 1 } },
  ]);
  expect(Object.keys(mock.responses)).toEqual(["ok"]);
  expect(mock.matchers).toBeUndefined();
});

test("bodies keep their meaning", async () => {
  const responseOf = async (sample: Omit<Sample, "url">) =>
    (await only([{ url: "/a", ...sample }])).mock.responses;
  const big = '{"id":12345678901234567890,"t":"{{x}}"}';
  expect(await responseOf({ body: big })).toEqual({
    ok: {
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: big.replace("{{", "\\{{"),
    },
  });
  expect(await responseOf({ body: '"text"' })).toMatchObject({
    ok: { headers: { "Content-Type": "application/json" }, body: '"text"' },
  });
  expect(await responseOf({ body: { a: "{{x}}", b: null } })).toMatchObject({
    ok: { body: { a: "\\{{x}}", b: null } },
  });
  expect(await responseOf({ body: "{broken" })).toMatchObject({
    ok: { body: "{broken" },
  });
  expect(
    await responseOf({
      headers: [["Content-Type", "text/plain; charset=windows-874"]],
      body: Buffer.from([0xa1, 0xd2]),
    }),
  ).toMatchObject({
    ok: {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: "กา",
    },
  });
  expect(
    await responseOf({
      headers: [...json, ["Content-Encoding", "gzip"]],
      body: gzipSync('{"a":1}'),
    }),
  ).toEqual({ ok: { status: 200, body: { a: 1 } } });
  expect(await responseOf({ status: 204, headers: [] })).toEqual({
    "no-content": { status: 204 },
  });
  expect(await responseOf({ status: 299, headers: [] })).toEqual({
    "status-299": { status: 299 },
  });
});

const signIn: Sample[] = [
  {
    method: "POST",
    url: "/login?api_key=k",
    sent: { user: "ann", password: "right" },
    headers: [
      ...json,
      ["X-Auth-Token", "abc"],
      ["Location", "/next?token=abc&a=1"],
    ],
    body: { user: { accessToken: "abc", pin_tokens: [1], isTokenOk: true } },
  },
  {
    method: "POST",
    url: "/login?api_key=k",
    sent: { user: "ann", password: "wrong" },
    status: 401,
    body: { message: "no" },
  },
];

test("secrets are hidden unless the person keeps them", async () => {
  const { key, mock, secrets } = await only(signIn);
  expect(JSON.stringify(mock)).not.toMatch(/abc|right|wrong|api_key/);
  expect(mock.responses.ok).toMatchObject({
    headers: { "X-Auth-Token": "***", Location: "/next?token=***&a=1" },
    body: { user: { accessToken: "***", pin_tokens: [0], isTokenOk: true } },
  });
  expect(mock.matchers).toBeUndefined();
  expect(Object.keys(mock.responses)).toEqual(["ok", "unauthorized"]);
  expect(secrets.map(({ place }) => place)).toEqual([
    "X-Auth-Token",
    "Location token",
    "user.accessToken",
    "user.pin_tokens[*]",
  ]);
  expect(secrets.every(({ hidden }) => hidden)).toBe(true);

  const kept = await only(signIn, { keepSecrets: [key] });
  expect(kept.secrets.every(({ hidden }) => !hidden)).toBe(true);
  expect(kept.mock.responses.ok?.body).toMatchObject({
    user: { accessToken: "abc" },
  });
  expect(kept.mock.matchers?.map(({ body }) => body)).toEqual([
    { fields: { password: "right" } },
    { fields: { password: "wrong" } },
  ]);
});

test("a secret in text is hidden in JSON and pointed out elsewhere", async () => {
  const text = await only([
    { url: "/a", body: '{"n":12345678901234567890,"token":"abc"}' },
  ]);
  expect(text.mock.responses.ok?.body).toContain('"token":"***"');
  expect(text.secrets).toEqual([{ place: "token", hidden: true }]);
  const html = await only([
    {
      url: "/a",
      headers: [["Content-Type", "text/html"]],
      body: "<script>token = 'abc'</script>",
    },
  ]);
  expect(html.secrets).toEqual([{ place: "body", hidden: false }]);
});

test("paths that differ only by an id can be merged", async () => {
  const uuid = "0b5f7f0e-5a55-4c5b-9d0a-3f1f3a1f2c11";
  const samples: Sample[] = [
    { url: "/shops/7/orders/101", body: { id: 101, a: 1 } },
    { url: "/shops/7/orders/102", body: { id: 102, a: 2 } },
    { url: "/shops/7/orders/new", body: {} },
  ];
  const apart = await propose(samples);
  expect(apart.mocks).toHaveLength(3);
  expect(apart.suggestions).toEqual([
    {
      key: "GET /shops/:id/orders/:id",
      url: "/shops/7/orders/:id",
      paths: ["/shops/7/orders/101", "/shops/7/orders/102"],
    },
  ]);
  const merge = apart.suggestions.map(({ key }) => key);
  const { mocks, suggestions } = await propose(samples, { merge });
  expect(suggestions).toEqual([]);
  expect(mocks).toHaveLength(2);
  expect(mocks[0]).toMatchObject({
    isMerged: true,
    mock: {
      url: "/shops/7/orders/:id",
      responses: { ok: { body: { id: "{{params.id}}", a: 2 } } },
    },
  });
  const both = await propose(
    [
      { url: `/a/1/b/${uuid}`, body: { id: uuid } },
      { url: "/a/2/b/x-3", body: { id: 3 } },
    ],
    { merge: ["GET /a/:id/b/:id"] },
  );
  expect(both.mocks[0]?.mock).toMatchObject({
    url: "/a/:id2/b/:id",
    responses: { ok: { body: { id: 3 } } },
  });
  const texts = await propose(
    [
      { url: "/a/1", body: { id: "1" } },
      { url: `/a/${uuid}`, body: { id: uuid } },
    ],
    { merge: ["GET /a/:id"] },
  );
  expect(texts.mocks[0]?.mock.responses.ok?.body).toEqual({
    id: "{{params.id}}",
  });
});

test("answers for an existing mock are added to it", async () => {
  const existing: MockFile = {
    id: "search",
    method: "GET",
    url: { regex: "/s.*" },
    responses: { ok: { status: 200, body: { hit: "a" } } },
    matchers: [{ id: "matcher-1", query: { name: "a" }, response: "ok" }],
  };
  const samples: Sample[] = [
    { url: "/search?name=b", body: { hit: "b" }, mock: "search" },
    { url: "/search?name=c", body: { hit: "a" }, mock: "search" },
  ];
  const { mock, isNew, added } = await only(samples, { mocks: [existing] });
  expect({ isNew, added }).toEqual({ isNew: false, added: ["ok-2"] });
  expect(mock.matchers).toEqual([
    existing.matchers?.[0],
    { id: "matcher-2", query: { name: "b" }, response: "ok-2" },
    { id: "matcher-3", query: { name: "c" }, response: "ok" },
  ]);
  const bare = await only(
    [{ url: "/search", body: { all: true }, mock: "search" }],
    { mocks: [existing] },
  );
  expect(bare.mock.default).toBe("ok-2");
  const gone = await only(samples, { mocks: [{ ...existing, id: "other" }] });
  expect(gone.mock.id).toBe("get-search");
});

test("odd paths still make a mock that can be saved", async () => {
  const { mocks } = await propose([
    { url: "/:a/b*c" },
    { url: "/ก" },
    { url: "/a" },
    { url: "/a/" },
  ]);
  expect(mocks.map(({ mock }) => mock.url)).toEqual([
    "/%3Aa/b%2Ac",
    "/ก",
    "/a",
    "/a/",
  ]);
  expect(new Set(mocks.map(({ mock }) => mock.id)).size).toBe(4);
});

test("what cannot be a mock is listed with the reason", async () => {
  const recorder = await record(
    { url: "/logo", body: Buffer.from([0x89, 0x50, 0xff]) },
    { url: "/zero", body: "a\0b" },
    { url: "/odd", headers: [["Content-Encoding", "odd"]], body: "x" },
    { url: "/big", body: "x".repeat(mostRecordedBytes + 1) },
    {
      url: "/bomb",
      headers: [["Content-Encoding", "identity, gzip"]],
      body: gzipSync(Buffer.alloc(mostRecordedBytes + 1)),
    },
    { url: "/p", method: "PROPFIND" },
  );
  expect(recorder.exchanges).toEqual([]);
  expect(recorder.skipped.map(({ path, reason }) => [path, reason])).toEqual([
    ["/logo", "binary"],
    ["/zero", "binary"],
    ["/odd", "binary"],
    ["/big", "too-large"],
    ["/bomb", "too-large"],
    ["/p", "method"],
  ]);
});

test("the recorder says when it changes and stops when it is full", async () => {
  const recorder = await record(
    ...Array.from({ length: 2001 }, (_, index) => ({ url: `/${index}` })),
  );
  expect(recorder.exchanges).toHaveLength(2000);
  expect(recorder.skipped).toMatchObject([{ path: "/2000", reason: "full" }]);
  let changes = 0;
  const stopListening = recorder.subscribe(() => {
    changes += 1;
  });
  recorder.stop();
  recorder.start();
  expect(recorder).toMatchObject({ recording: true, skipped: [] });
  recorder.drop(recorder.exchanges.slice(1));
  expect(recorder.exchanges).toHaveLength(1);
  recorder.stop();
  expect(changes).toBe(3);
  stopListening();
  recorder.start();
  expect(changes).toBe(3);
});

test("passwords become conditions only when asked and when nothing else tells the answers apart", async () => {
  const signIn = (sent: object, status: number): Sample => ({
    method: "POST",
    url: "/login",
    sent,
    status,
    body: {},
  });
  const { exchanges } = await record(
    signIn({ user: "ann", password: "1234", token: "a" }, 200),
    signIn({ user: "ann", password: "12345", token: "b" }, 401),
  );
  const matchersOf = (matchPasswords?: boolean) =>
    proposeMocks(exchanges, [], {
      merge: [],
      keepSecrets: [],
      ...(matchPasswords !== undefined && { matchPasswords }),
    }).mocks[0]?.mock.matchers;
  expect(matchersOf()).toBeUndefined();
  expect(matchersOf(true)).toEqual([
    { id: "matcher-1", body: { fields: { password: "1234" } }, response: "ok" },
    {
      id: "matcher-2",
      body: { fields: { password: "12345" } },
      response: "unauthorized",
    },
  ]);
  const different = await record(
    signIn({ user: "ann", password: "1234" }, 200),
    signIn({ user: "bob", password: "••••" }, 401),
  );
  const [only] = proposeMocks(different.exchanges, [], {
    merge: [],
    keepSecrets: [],
    matchPasswords: true,
  }).mocks;
  expect(only?.mock.matchers).toMatchObject([
    { body: { fields: { user: "ann" } } },
    { body: { fields: { user: "bob" } } },
  ]);
});

const userQuery = "query GetUser($id: ID!) { user(id: $id) { id name } }";
const user = (id: string, name: string): Sample => ({
  method: "POST",
  url: "/graphql",
  sent: { operationName: "GetUser", query: userQuery, variables: { id } },
  body: { data: { user: { id, name } } },
});

test("GraphQL operations at one URL become a mock each", async () => {
  const login = 'mutation { login(name: "a", password: "x") { ok } }';
  const { mocks, suggestions } = await propose([
    user("1", "Ann"),
    user("2", "Bob"),
    {
      url: `/graphql?${new URLSearchParams({ query: "{ me { id } }" })}`,
      body: { data: { me: { id: "1" } } },
    },
    {
      method: "POST",
      url: "/graphql",
      sent: { query: login },
      body: { data: { login: { ok: true } } },
    },
    { method: "POST", url: "/graphql", sent: { query: "subscription { a }" } },
  ]);
  expect(suggestions).toEqual([]);
  expect(mocks.map(({ mock }) => [mock.id, mock.graphql])).toEqual([
    ["query-get-user", { type: "query", operation: "GetUser" }],
    ["query-me", { type: "query", field: "me" }],
    ["mutation-login", { type: "mutation", field: "login" }],
    ["post-graphql", undefined],
  ]);
  const [first, me, hidden] = mocks.map(({ mock }) => mock);
  expect(first).toMatchObject({
    method: "POST",
    url: "/graphql",
    matchers: [
      { body: { fields: { "variables.id": "1" } }, response: "ok" },
      { body: { fields: { "variables.id": "2" } }, response: "ok-2" },
    ],
    check: { body: { query: userQuery, variables: { id: "1" } } },
  });
  expect(me).toMatchObject({
    method: "POST",
    check: { body: { query: "{ me { id } }" } },
  });
  expect(me?.check).not.toHaveProperty("url");
  expect(hidden?.check).toBeUndefined();
});

test("a sample query keeps secret variables only when asked", async () => {
  const sent = {
    operationName: "Login",
    query: "mutation Login($in: In!) { login(in: $in) { ok } }",
    variables: { in: [{ name: "a", password: "x" }], count: 1 },
  };
  const sample = { method: "POST", url: "/graphql", sent };
  const hidden = await only([sample]);
  expect(hidden.mock.check?.body).toEqual({
    query: sent.query,
    variables: { in: [{ name: "a" }], count: 1 },
  });
  const kept = await only([sample], { keepSecrets: [hidden.key] });
  expect(kept.mock.check?.body).toEqual({
    query: sent.query,
    variables: sent.variables,
  });
  const { query: _query, ...persisted } = sent;
  const { mock } = await only([{ ...sample, sent: persisted }]);
  expect(mock.graphql).toEqual({ operation: "Login" });
  expect(mock.check).toBeUndefined();
});

test("a GraphQL mock that missed gets matchers from the variables", async () => {
  const existing: MockFile = {
    schemaVersion: 2,
    id: "get-user",
    method: "POST",
    url: "/graphql",
    graphql: { operation: "GetUser" },
    responses: { ok: { body: { data: null } } },
  };
  const samples = [{ ...user("3", "Cat"), mock: "get-user" }];
  const { mock } = await only(samples, { mocks: [existing] });
  expect(mock.graphql).toEqual(existing.graphql);
  expect(mock.matchers).toMatchObject([
    { body: { fields: { "variables.id": "3" } }, response: "ok-2" },
  ]);
});
