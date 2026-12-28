import { describe, expect, test } from "vitest";
import {
  endpointId,
  endpointKey,
  endpointText,
  isCloseCode,
  MockviaError,
  parseMock,
  withVersion,
} from "../src/index.js";

const text = (rest: string, kind = "websocket: {}") =>
  `id: m\nmethod: GET\nurl: /ws/:id\n${kind}\n${rest}`;

function problemsOf(yaml: string) {
  try {
    parseMock("m.yaml", yaml);
  } catch (error) {
    if (!(error instanceof MockviaError)) throw error;
    return error.diagnostics.map(({ line, message }) => `${line} ${message}`);
  }
  return [];
}

const messages = (list: string) =>
  text(`responses: { ok: { messages: ${list} } }`);

test("a WebSocket mock is a new kind of endpoint", () => {
  const { mock, warnings } = parseMock(
    "m.yaml",
    text(
      `default: ok
responses:
  ok: { messages: [{ body: "{{now}}", delayMs: 5 }, { close: { code: 4000 } }] }
  hush: { state: { clear: true } }
matchers:
  - { id: a, when: connect, query: { x: 1 }, response: ok }
  - { id: b, query: { x: 1 }, response: ok }
state: cart`,
      "websocket: { connect: ok }",
    ),
  );
  expect(warnings).toEqual([]);
  expect(withVersion(mock).schemaVersion).toBe(2);
  expect([endpointText(mock), endpointId(mock)]).toEqual([
    "WS /ws/:id",
    "ws-ws-id",
  ]);
  const { websocket: _websocket, ...plain } = mock;
  expect(endpointKey(mock)).not.toBe(endpointKey(plain));
});

test("close codes are those that a server may send", () => {
  const codes = [999, 1000, 1005, 1006, 1014, 1015, 2999, 3000, 4999, 5000];
  expect(codes.filter(isCloseCode)).toEqual([1000, 1014, 3000, 4999]);
});

describe("a problem is explained at its line", () => {
  test.each([
    [messages("[{}]"), '5 "0" ต้องมีหนึ่งอย่างจาก body, close, fault'],
    [messages("[{ body: 1, fault: reset }]"), '5 "0" ต้องมีหนึ่งอย่างจาก'],
    [messages("[{ fault: reset }, { body: 1 }]"), '5 "0" ต้องอยู่ท้ายสุด'],
    [messages("[{ close: { code: 1006 } }]"), '5 "code" ใช้ได้เฉพาะ 1000-1003'],
    [
      messages(`[{ close: { reason: ${"ก".repeat(42)} } }]`),
      '5 "reason" ยาวได้ไม่เกิน 123',
    ],
    [messages("[{ body: '{{nope}}' }]"), "5 "],
    [
      text("responses: {}", "websocket: { connect: no }"),
      '4 ไม่มี response "no"',
    ],
    [
      text("responses: { ok: { status: 200 } }"),
      "5 mock ของ WebSocket ใช้ status",
    ],
    [
      text("responses: { ok: { messages: [{ body: 1 }] } }", "order: 1"),
      "5 ใช้ได้เฉพาะ mock ของ WebSocket",
    ],
    [
      text("responses: {}\nmatchers: [{ id: a, when: connect }]", "order: 1"),
      "6 ใช้ได้เฉพาะ mock ของ WebSocket",
    ],
    [
      text(
        "responses: {}\nmatchers: [{ id: a, when: connect, body: { regex: a } }]",
      ),
      '6 matcher "a" ตรวจตอนเชื่อมต่อ',
    ],
    [
      text(
        "responses: {}\nmatchers: [{ id: a, when: connect, groups: [{ any: [{ body: x, is: 1 }] }] }]",
      ),
      '6 matcher "a" ตรวจตอนเชื่อมต่อ',
    ],
    [
      text("responses: {}").replace("GET", "POST"),
      "2 mock ของ WebSocket ต้องใช้ method GET",
    ],
    [
      text("responses: {}", "websocket: {}\ngraphql: {}"),
      "5 ใช้พร้อมกับ websocket",
    ],
  ])("%s", (yaml, expected) => {
    expect(problemsOf(yaml).join("\n")).toContain(expected);
  });
});
