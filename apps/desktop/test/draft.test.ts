import type { LogEntry } from "@mockvia/engine";
import { type MockFile, mockFileSchema } from "@mockvia/schema";
import { expect, test } from "vitest";
import {
  autoId,
  copyOf,
  freeId,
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
  draftProblems,
  isUnsaved,
  type MatcherDraft,
  type MockDraft,
  matcherDraft,
  mockDraft,
  mockFile,
  type ResponseDraft,
  responseDraft,
  responseFile,
  summaryOf,
  withBodyMode,
  withJson,
} from "../src/model/draft.js";
import { newRow } from "../src/model/rows.js";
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

test("a matcher is summed up in one line", () => {
  const [one, two, , , five] = mockDraft(full).matchers as MatcherDraft[];
  expect(summaryOf(one as MatcherDraft)).toEqual([
    "?a=1",
    "?b",
    "Accept~.*json",
    "body.user.name=x",
    "body.items[0].id=2",
    "state.filled",
    "state[{{params.id}}]",
    "!state[2]",
  ]);
  expect(summaryOf(two as MatcherDraft)).toEqual(["body~x+"]);
  expect(summaryOf(five as MatcherDraft)).toEqual([]);
  const missing = matcherDraft({ id: "m", query: { a: { exists: false } } });
  expect(summaryOf(missing)).toEqual(["!?a"]);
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
