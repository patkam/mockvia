import { STATUS_CODES } from "node:http";
import packageFile from "../package.json" with { type: "json" };
import type { LogEntry, LoggedHeader } from "./request-log.js";
import type { LoggedSocket } from "./socket-log.js";

const httpVersion = "HTTP/1.1";

function headerOf(headers: readonly LoggedHeader[], wanted: string) {
  return headers.find(({ name }) => name.toLowerCase() === wanted)?.value;
}

function messagesOf({ messages }: LoggedSocket) {
  return messages
    .filter(({ kind }) => kind === "message")
    .map(({ from, time, body }) => ({
      type: from === "client" ? "send" : "receive",
      time: Date.parse(time) / 1000,
      opcode: 1,
      data: body?.text ?? "",
    }));
}

function toHarEntry(entry: LogEntry) {
  const {
    headers,
    body,
    responseHeaders,
    responseBody,
    durationMs = 0,
  } = entry;
  const status = entry.status ?? 0;
  return {
    startedDateTime: entry.time,
    time: durationMs,
    request: {
      method: entry.method,
      url: `http://${headerOf(headers, "host") ?? "127.0.0.1"}${entry.url}`,
      httpVersion,
      cookies: [],
      headers,
      queryString: entry.query,
      headersSize: -1,
      bodySize: body.size,
      ...(body.size > 0 && {
        postData: {
          mimeType: headerOf(headers, "content-type") ?? "",
          text: body.text,
        },
      }),
    },
    response: {
      status,
      statusText: STATUS_CODES[status] ?? "",
      httpVersion,
      cookies: [],
      headers: responseHeaders,
      content: {
        size: responseBody.size,
        mimeType: headerOf(responseHeaders, "content-type") ?? "",
        text: responseBody.text,
      },
      redirectURL: headerOf(responseHeaders, "location") ?? "",
      headersSize: -1,
      bodySize: responseBody.size,
    },
    cache: {},
    ...(entry.websocket && {
      _resourceType: "websocket",
      _webSocketMessages: messagesOf(entry.websocket),
    }),
    timings: { send: 0, wait: durationMs, receive: 0 },
    _mockvia: {
      outcome: entry.outcome,
      session: entry.session,
      graphql: entry.graphql,
      mock: entry.mock,
      matcher: entry.matcher,
      response: entry.response,
      warnings: entry.warnings,
    },
  };
}

export function toHar(entries: readonly LogEntry[]) {
  const { version } = packageFile;
  return {
    log: {
      version: "1.2",
      creator: { name: "Mockvia", version },
      entries: entries.map(toHarEntry),
    },
  };
}

export type HarLog = ReturnType<typeof toHar>;
