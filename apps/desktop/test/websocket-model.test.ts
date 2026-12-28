import type { LogEntry } from "@mockvia/engine";
import type { SocketMessage } from "@mockvia/schema";
import { expect, test } from "vitest";
import { withLogEvent } from "../src/app/project-watch.js";
import {
  matcherOfMessage,
  mockOf,
  newWebsocketMock,
  testRequestOf,
  withoutResponse,
} from "../src/model/changes.js";
import { parseCurl } from "../src/model/curl.js";
import {
  matcherFile,
  mockDraft,
  mockFile,
  withWhen,
} from "../src/model/draft.js";
import { messageDraft, messageFile } from "../src/model/messages.js";

test("a cURL of a WebSocket becomes a WebSocket mock", () => {
  const curl = parseCurl(
    "curl 'wss://shop.test/live?room=7' -H 'Upgrade: websocket' -H 'X-App: 1'",
  );
  if (!curl) throw new Error("not read");
  const file = mockFile(mockOf(curl, ["ws-live"]));
  expect(file).toMatchObject({
    schemaVersion: 2,
    id: "ws-live-2",
    method: "GET",
    url: "/live",
    websocket: { connect: "message" },
    matchers: [{ when: "connect", query: { room: "7" }, response: "message" }],
  });
  expect(testRequestOf(curl)).toMatchObject({
    url: "/live?room=7",
    websocket: "connect",
  });
  const plain = { ...curl, url: "/live" };
  expect(mockOf(plain, [])).toMatchObject({ id: "ws-live", matchers: [] });
});

test("a message becomes the conditions of a matcher", () => {
  expect(matcherFile(matcherOfMessage('{"type":"a"}', "m"), [])).toEqual({
    id: "m",
    body: { fields: { type: "a" } },
  });
  expect(matcherFile(matcherOfMessage("hi (1)", "m"), []).body).toEqual({
    regex: "hi \\(1\\)",
  });
});

test("every kind of message is kept as it was written", () => {
  const messages: SocketMessage[] = [
    { body: { a: [1] } },
    { body: "plain", delayMs: 5 },
    { body: "{{body}}" },
    { close: {} },
    { close: { code: 4000, reason: "bye" }, delayMs: 1 },
    { fault: "reset" },
    { fault: "timeout" },
  ];
  expect(messages.map((file) => messageFile(messageDraft(file)))).toEqual(
    messages,
  );
  const typed = { ...messageDraft({ body: {} }), body: '"text"' };
  expect(messageFile(typed)).toEqual({ body: '"text"' });
});

test("a matcher for connecting has no conditions on the message", () => {
  const matcher = withWhen(matcherOfMessage('{"type":"a"}', "m"), "connect");
  expect(matcherFile(matcher, [])).toEqual({ id: "m", when: "connect" });
  expect(withWhen(matcher, undefined).when).toBeUndefined();
});

test("deleting the response sent on connect unwires it", () => {
  const draft = newWebsocketMock([]);
  const key = draft.responses[0]?.key as number;
  expect(mockFile(withoutResponse(draft, key)).websocket).toEqual({});
  const saved = mockFile(draft);
  expect(mockFile(mockDraft(saved))).toEqual(saved);
});

test("a full log keeps the connections that are still open", () => {
  const entries = Array.from(
    { length: 1000 },
    (_, id) =>
      ({
        id,
        status: 101,
        ...(id === 0 && { websocket: { messages: [], count: 0 } }),
      }) as unknown as LogEntry,
  );
  const entry = { id: 1000, status: 200 } as LogEntry;
  const next = withLogEvent(entries, { type: "added", entry });
  expect(next).toHaveLength(1000);
  expect(next.map(({ id }) => id).slice(0, 2)).toEqual([0, 2]);
});
