import {
  isCloseCode,
  type MockResponse,
  messageSchema,
  type SocketMessage,
} from "@mockvia/schema";
import { readJson, writeJson } from "./json-text.js";
import { isDelay, isWhole, numberOf } from "./numbers.js";
import { newKey } from "./rows.js";

export const messageKinds = [
  "json",
  "text",
  "close",
  "reset",
  "timeout",
] as const;
export type MessageKind = (typeof messageKinds)[number];

export interface MessageDraft {
  key: number;
  kind: MessageKind;
  body: string;
  code: string;
  reason: string;
  delayMs: string;
}

const wholeSlot = /^\{\{[^{}]*\}\}$/;

export const endsConnection = (kind: MessageKind) =>
  kind !== "json" && kind !== "text";

export function messageDraft(file: SocketMessage): MessageDraft {
  const { body, close, fault, delayMs } = file;
  const isJson =
    body !== undefined && (typeof body !== "string" || wholeSlot.test(body));
  return {
    key: newKey(),
    kind: close ? "close" : (fault ?? (isJson ? "json" : "text")),
    body:
      body === undefined
        ? ""
        : typeof body === "string"
          ? body
          : writeJson(body),
    code: close?.code === undefined ? "" : String(close.code),
    reason: close?.reason ?? "",
    delayMs: delayMs === undefined ? "" : String(delayMs),
  };
}

function bodyOf({ kind, body }: MessageDraft): SocketMessage["body"] {
  if (kind === "text") return body;
  const read = readJson(body);
  if (!read.ok || read.lossy) return body;
  const isText = typeof read.value === "string";
  return isText && !wholeSlot.test(read.value as string)
    ? body
    : (read.value as SocketMessage["body"]);
}

function closeOf({ code, reason }: MessageDraft): SocketMessage["close"] {
  const given = numberOf(code);
  return {
    ...(given !== undefined && { code: given }),
    ...(reason !== "" && { reason }),
  };
}

export function messageFile(draft: MessageDraft): SocketMessage {
  const { kind } = draft;
  const delayMs = numberOf(draft.delayMs);
  const delay = delayMs !== undefined && { delayMs };
  switch (kind) {
    case "close":
      return { close: closeOf(draft), ...delay };
    case "reset":
    case "timeout":
      return { fault: kind, ...delay };
    default:
      return { body: bodyOf(draft), ...delay };
  }
}

export function newMessage(delayMs = ""): MessageDraft {
  return { ...messageDraft({ body: {} }), delayMs };
}

const isCode = (text: string) =>
  text.trim() === "" ||
  (isWhole(text, 1000, 4999) && isCloseCode(Number(text)));

export type MessageProblem = "delay" | "json" | "closeCode" | "closeReason";

export function messageProblems(draft: MessageDraft): MessageProblem[] {
  const { kind, body, code, reason, delayMs } = draft;
  const problems: MessageProblem[] = [];
  if (!isDelay(delayMs)) problems.push("delay");
  if (kind === "json" && !readJson(body).ok) problems.push("json");
  if (kind !== "close") return problems;
  if (!isCode(code)) problems.push("closeCode");
  if (!messageSchema.safeParse({ close: { reason } }).success) {
    problems.push("closeReason");
  }
  return problems;
}

export interface MessagesSummary {
  kind: "messages" | "close" | "reset" | "timeout";
  count: number;
}

export function messagesSummary(
  messages: NonNullable<MockResponse["messages"]>,
): MessagesSummary {
  const count = messages.filter(({ body }) => body !== undefined).length;
  const last = messages.at(-1);
  if (count > 0 || !last) return { kind: "messages", count };
  return { kind: last.close ? "close" : (last.fault ?? "messages"), count };
}
