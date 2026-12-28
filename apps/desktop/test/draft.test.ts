import type { LogEntry } from "@mockvia/engine";
import {
  freeId,
  type Matcher,
  type MockFile,
  mockFileSchema,
} from "@mockvia/schema";
import { expect, test } from "vitest";
import {
  autoId,
  copyOf,
  matcherOf,
  mockOf,
  moved,
  newMock,
  requestOf,
  responseTemplates,
  sampleRequest,
  templateNames,
  testRequestOf,
  withMatcher,
  withoutResponse,
  withResponse,
} from "../src/model/changes.js";
import {
  conditionsInJson,
  conditionsOfMatcher,
  draftProblems,
  isUnsaved,
  type MatcherDraft,
  type MockDraft,
  matcherDraft,
  matcherFile,
  mockDraft,
  mockFile,
  type ResponseDraft,
  responseDraft,
  responseFile,
  withBodyMode,
  withJson,
} from "../src/model/draft.js";
import {
  type ConditionDraft,
  groupFile,
  newCondition,
  newGroup,
  operatorOf,
  operators,
  operatorsFor,
  withOperator,
  withSource,
} from "../src/model/groups.js";
import { newRow } from "../src/model/rows.js";
import { sentenceOf, type Words } from "../src/model/sentence.js";
import { templateNamesOf } from "../src/model/suggestions.js";

const full: MockFile = {
  schemaVersion: 1,
  id: "order",
  method: "PUT",
  url: { regex: "/orders/\\d+", ignoreCase: true },
  order: 2,
  state: "orders",
  default: "ok",
  responses: {
    ok: {
      label: { th: "สำเร็จ", en: "OK" },
      status: 200,
      headers: { "Set-Cookie": ["a=1", "b=2"] },
      off: { headers: { Old: "1" } },
      notes: { headers: { Old: "ของเดิม" } },
      body: { id: "{{body.id}}", at: "{{now}}" },
      state: { update: { key: "{{params.id}}" } },
      delayMs: 100,
    },
    all: { body: "{{state.orders}}", state: { add: "{{body}}" } },
    text: { body: "สวัสดี", state: { remove: "{{params.id}}" } },
    broken: { fault: "reset", state: { clear: true } },
    changed: {
      state: { update: { key: "1", value: { done: true } } },
    },
    added: { state: { add: { id: 1 } } },
  },
  matchers: [
    {
      id: "one",
      query: { a: 1, b: { exists: true } },
      exactQuery: true,
      headers: { Accept: { regex: ".*json", ignoreCase: true } },
      body: { fields: { "user.name": "x", "items[0].id": 2 } },
      state: { empty: false, has: "{{params.id}}", missing: "2" },
      response: "all",
      off: {
        query: { c: "3" },
        headers: { Old: "1" },
        fields: { gone: { exists: false } },
      },
      notes: {
        query: { a: "หน้า" },
        headers: { Accept: "json" },
        fields: { "user.name": "ชื่อ" },
      },
    },
    { id: "two", body: { regex: "x+", ignoreCase: true }, response: "ok" },
    { id: "three", body: { fields: { "list[*].id": 1 } }, response: "ok" },
    {
      id: "four",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: { fields: { user: "a" } },
      state: { empty: true },
    },
    { id: "five" },
  ],
};

const response = (change: Partial<ResponseDraft>) =>
  responseFile({ ...responseDraft("r", {}), ...change });

test("a mock file reads into a draft and writes back the same", () => {
  expect(mockFileSchema.safeParse(full).error).toBeUndefined();
  const draft = mockDraft(full);
  expect(mockFile(draft)).toEqual(full);
  expect(isUnsaved(draft)).toBe(false);
  expect(isUnsaved({ ...draft, method: "GET" })).toBe(true);
  expect(isUnsaved({ ...draft, base: undefined })).toBe(true);
  expect(draftProblems(draft)).toEqual([]);
  expect(draft.matchers.map(({ bodyMode }) => bodyMode)).toEqual([
    "json",
    "regex",
    "fields",
    "form",
    "none",
  ]);
});

test("a small mock file stays small", () => {
  const small: MockFile = {
    id: "a",
    method: "GET",
    url: "/a",
    responses: { ok: { status: 200 } },
  };
  expect(mockFile(mockDraft(small))).toEqual(small);
});

test("a JSON body keeps what the file format cannot hold", () => {
  expect(response({ bodyType: "json", body: '{"a":{{body.id}}}' })).toEqual({
    body: { a: "{{body.id}}" },
  });
  expect(response({ bodyType: "json", body: "{{body}}" })).toEqual({
    body: "{{body}}",
  });
  const big = '{"id":12345678901234567890}';
  const file = response({ bodyType: "json", body: big });
  expect(file).toEqual({
    headers: { "Content-Type": "application/json" },
    body: big,
  });
  expect(responseDraft("r", file)).toMatchObject({
    bodyType: "json",
    body: big,
  });
  expect(responseFile(responseDraft("r", file))).toEqual(file);
  expect(response({ bodyType: "json", body: '"hi"' }).body).toBe('"hi"');
  expect(response({ bodyType: "json", body: "{" }).body).toBe("{");
  const typed = {
    headers: { "Content-Type": "application/json" },
    body: '{"a":1}',
  };
  expect(responseDraft("r", typed).bodyType).toBe("text");
});

test("editing the JSON keeps notes, disabled rows and rows it cannot show", () => {
  const [matcher] = mockDraft(full).matchers as [MatcherDraft];
  const more = {
    ...matcher,
    fields: [
      ...matcher.fields,
      newRow({ name: "tags[*]", value: "x" }),
      newRow({ value: "unnamed" }),
    ],
  };
  const next = withJson(more, '{"user":{"name":"y"},"n":1}');
  expect(
    next.fields.map(({ name, value, on, note }) => [name, value, on, note]),
  ).toEqual([
    ["user.name", "y", true, "ชื่อ"],
    ["n", "1", true, ""],
    ["gone", "", false, ""],
    ["tags[*]", "x", true, ""],
  ]);
  expect(withJson(more, "{").fields).toBe(more.fields);
  expect(conditionsInJson(" ")).toEqual({ ok: true, fields: {} });
  expect(conditionsInJson('"text"')).toMatchObject({ ok: false });
  expect(conditionsInJson('{"a":12345678901234567890}')).toMatchObject({
    lossy: true,
  });
  expect(withBodyMode(next, "json").json).toContain('"name": "y"');
  expect(withBodyMode(next, "regex").bodyMode).toBe("regex");
});

test("choosing form asks for the form content type once", () => {
  const form = withBodyMode(matcherDraft({ id: "m" }), "form");
  expect(form.headers).toMatchObject([{ name: "Content-Type", kind: "regex" }]);
  expect(withBodyMode(form, "form").headers).toHaveLength(1);
});

test("problems the engine cannot see are listed", () => {
  const draft = mockDraft(full);
  const [first, second] = draft.responses as [ResponseDraft, ResponseDraft];
  const [matcher] = draft.matchers as [MatcherDraft];
  const twice = [newRow({ name: "a" }), newRow({ name: "a" })];
  const wrong: MockDraft = {
    ...draft,
    order: "x",
    responses: [
      { ...first, status: "99", delayMs: "-1", body: "{", actionValue: "{" },
      { ...second, id: "ok", actionValue: "" },
      { ...first, id: "blank", actionValue: " " },
    ],
    matchers: [
      { ...matcher, query: twice, json: "{" },
      { ...matcher, id: "x", bodyMode: "regex", fields: twice },
    ],
  };
  expect(draftProblems(wrong)).toEqual([
    { code: "order" },
    { code: "duplicateId", id: "ok" },
    { code: "duplicateRow", matcher: "one", name: "a" },
    { code: "matcherJson", matcher: "one" },
    { code: "status", response: "ok" },
    { code: "delay", response: "ok" },
    { code: "json", response: "ok" },
    { code: "actionJson", response: "ok" },
    { code: "actionJson", response: "ok" },
  ]);
  expect(mockFile(wrong).responses.ok).toBeDefined();
});

const words: Words = (phrase, values = {}) =>
  [phrase, ...Object.values(values)].join(" ");
const sentence = (matcher: MatcherDraft | undefined) =>
  sentenceOf(conditionsOfMatcher(matcher as MatcherDraft), words);

test("a matcher is summed up in one sentence", () => {
  const [one, two, , , five] = mockDraft(full).matchers;
  expect(sentence(one)).toBe(
    [
      "a = 1",
      "exists b",
      "only",
      "regex Accept .*json",
      "user.name = x",
      "items[0].id = 2",
      "filled",
      "has {{params.id}}",
      "lacks 2",
    ].join(" and "),
  );
  expect(sentence(two)).toContain("regex body x+");
  expect(sentence(five)).toBe("");
  const other = matcherDraft({
    id: "m",
    query: { a: { exists: false }, b: { not: "" }, c: { not: { regex: "x" } } },
    exactQuery: true,
    state: { empty: true },
  });
  expect(sentence(other)).toBe(
    'missing a and b ≠ "" and notRegex c x and only and empty',
  );
});

const grouped: Matcher = {
  id: "m",
  query: { name: "xxx" },
  groups: [
    {
      any: [
        { body: "type", is: "vip" },
        { body: "type", is: "gold", note: "ลูกค้าทอง" },
        {
          all: [
            { header: "X-Role", is: { not: "admin" } },
            { text: { regex: ".*z.*" } },
          ],
        },
        { query: "off", is: 1, off: true },
      ],
    },
  ],
};

test("groups are kept as written, and read as a sentence", () => {
  const draft = matcherDraft(grouped);
  expect(matcherFile(draft, [])).toEqual(grouped);
  expect(sentence(draft)).toBe(
    "name = xxx and (type = vip or gold or (X-Role ≠ admin and regex body .*z.*))",
  );
  const same = matcherDraft({
    id: "m",
    query: { type: "a" },
    groups: [{ any: [{ body: "type", is: 1 }] }],
  });
  expect(sentence(same)).toBe("query type = a and body type = 1");
  const alone = matcherDraft({
    id: "m",
    groups: [
      {
        any: [
          { query: "a", is: 1 },
          { query: "b", is: 2 },
        ],
      },
    ],
  });
  expect(sentence(alone)).toBe("a = 1 or b = 2");
});

test("rows of a group change what they look at and how", () => {
  const blank = newCondition();
  expect(groupFile({ ...newGroup(), items: [blank] })).toEqual([]);
  const named = { ...blank, row: newRow({ name: "a", value: "x" }) };
  const file = (item: ConditionDraft) =>
    groupFile({ ...newGroup("all"), items: [item] })[0]?.all?.[0];
  expect(file(withOperator(named, "notRegex"))).toEqual({
    query: "a",
    is: { not: { regex: "x" } },
  });
  expect(file(withOperator(named, "missing"))).toEqual({
    query: "a",
    is: { exists: false },
  });
  const text = withSource(named, "text");
  expect(file(text)).toEqual({ text: { regex: "x" } });
  expect(withSource(text, "text")).toEqual(text);
  expect(operatorsFor("text")).not.toContain("is");
  expect(
    operators.map((name) => operatorOf(withOperator(named, name).row)),
  ).toEqual(operators);
});

test("a mock with groups is saved as version 2, and a sample meets it", () => {
  const draft = mockDraft({ ...full, method: "POST", matchers: [grouped] });
  expect(isUnsaved(draft)).toBe(false);
  expect(mockFile(draft).schemaVersion).toBe(2);
  expect(sampleRequest(draft, draft.matchers[0])).toMatchObject({
    url: "/?name=xxx",
    body: expect.stringContaining('"type": "vip"'),
  });
  const refusing = matcherDraft({ id: "m", query: { a: { not: 1 }, b: 2 } });
  expect(sampleRequest(draft, refusing).url).toBe("/?b=2");
  expect(templateNamesOf(draft, [])).toEqual(
    expect.arrayContaining(["body.type", "headers.X-Role", "query.off"]),
  );
});

test("new mocks and copies get their own names", () => {
  expect(freeId("a", ["a", "a-2"])).toBe("a-3");
  const draft = newMock(["get"]);
  expect(draft).toMatchObject({ id: "get-2", autoId: true, base: undefined });
  expect(autoId({ method: "ANY", url: "/" }, [])).toBe("mock");
  expect(autoId({ method: "GET", url: "/a/:id/\\d+" }, [])).toBe("get-a-id");
  expect(copyOf(full, ["order", "order-copy"]).id).toBe("order-copy-2");
  for (const name of templateNames) {
    const { draft: next } = withResponse(draft, name, responseTemplates[name]);
    expect(mockFileSchema.safeParse(mockFile(next)).success).toBe(true);
  }
});

test("responses and matchers are added, copied, moved and removed", () => {
  const draft = mockDraft(full);
  const { draft: more, matcher } = withMatcher(draft, draft.matchers[0]);
  expect(matcher).toMatchObject({ id: "one-copy", response: matcher.response });
  expect(withMatcher(more).matcher.id).toBe("matcher-7");
  const ok = draft.responses[0] as ResponseDraft;
  const less = withoutResponse(draft, ok.key);
  expect(mockFile(less).default).toBeUndefined();
  expect(less.matchers[1]?.response).toBeUndefined();
  expect(less.matchers[0]?.response).toBeDefined();
  const kept = withoutResponse(draft, draft.responses[1]?.key ?? 0);
  expect(mockFile(kept).default).toBe("ok");
  const { draft: first, response: added } = withResponse(
    { ...draft, responses: [], fallback: undefined },
    "ok",
    {},
  );
  expect(first.fallback).toBe(added.key);
  expect(moved([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
  expect(moved([1, 2, 3], 2, -5)).toEqual([3, 1, 2]);
});

const logged = {
  method: "POST",
  url: "/orders?page=2",
  headers: [
    { name: "Host", value: "localhost" },
    { name: "Authorization", value: "***" },
    { name: "X-Shop", value: "th" },
    { name: "Content-Type", value: "application/json" },
  ],
  body: { text: '{"id":1}', size: 8, truncated: false },
} as LogEntry;

test("a logged request becomes a mock with a matcher", () => {
  const request = requestOf(logged);
  expect(mockFile(mockOf(request, []))).toEqual({
    id: "post-orders",
    method: "POST",
    url: "/orders",
    default: "ok",
    responses: { ok: { status: 200, body: {} } },
    matchers: [
      {
        id: "matcher-1",
        query: { page: "2" },
        body: { fields: { id: 1 } },
        response: "ok",
        off: { headers: { "X-Shop": "th" } },
      },
    ],
  });
  const plain = { method: "PURGE", url: "/", headers: [], body: "" };
  expect(mockFile(mockOf(plain, []))).toMatchObject({ method: "ANY" });
  expect(mockOf(plain, []).matchers).toEqual([]);
  const cut = { ...logged, body: { ...logged.body, truncated: true } };
  expect(requestOf(cut).body).toBe("");
  const form = matcherOf(
    {
      method: "POST",
      url: "/",
      headers: [["Content-Type", "application/x-www-form-urlencoded"]],
      body: "a=1&=2",
    },
    "m",
  );
  expect(form).toMatchObject({ bodyMode: "form", fields: [{ name: "a" }] });
});

test("test requests come from cURL or from a matcher", () => {
  expect(testRequestOf(requestOf(logged)).url).toBe("/orders?page=2");
  expect(
    testRequestOf({ ...requestOf(logged), url: "http://a.co/x" }).url,
  ).toBe("/x");
  const draft = mockDraft(full);
  const [one, two, three, four] = draft.matchers;
  expect(sampleRequest(draft, one)).toMatchObject({
    method: "PUT",
    url: "/?a=1&b=x",
    headers: [{ name: "Accept", value: "x" }],
    body: expect.stringContaining('"id": 2'),
  });
  expect(sampleRequest(draft, two).body).toBe("");
  expect(sampleRequest(draft, three).body).toBe("{}");
  expect(sampleRequest(draft, four).body).toBe("user=a");
  const any = { ...draft, method: "ANY" as const, isRegex: false };
  expect(sampleRequest({ ...any, url: "/a/:id/*" })).toMatchObject({
    method: "GET",
    url: "/a/1/x",
  });
});

test("templates are suggested from the mock's own names", () => {
  const draft = { ...mockDraft(full), isRegex: false, url: "/orders/:id" };
  const stores = [{ name: "orders", key: "id", limit: 10, seed: [] }];
  const names = templateNamesOf(draft, stores);
  expect(names).toEqual(
    expect.arrayContaining([
      "params.id",
      "body.user.name",
      "query.a",
      "headers.Accept",
      "state.orders[params.id]",
      "now",
    ]),
  );
  expect(names).not.toContain("body.list[*].id");
  expect(templateNamesOf(mockDraft(full), [])).not.toContain("params.id");
});
