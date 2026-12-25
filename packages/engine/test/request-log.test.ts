import { Ajv } from "ajv";
import { expect, test } from "vitest";
import { type LogEvent, MockEngine, startServer } from "../src/index.js";
import { engineOf, project } from "./project.js";

const received = (url = "/a", headers: [string, string][] = []) => ({
  method: "GET",
  url,
  headers,
  body: new Uint8Array(),
  bodySize: 0,
});
const reply = {
  status: 200,
  headers: [],
  body: undefined,
  fault: undefined,
  warnings: [],
  stateChange: undefined,
};

async function exchange() {
  const engine = engineOf(
    [
      `id: login
method: POST
url: /login
state: cart
responses:
  ok:
    headers: { Set-Cookie: [sid=top-secret, b=2], Location: /home }
    state: { add: { name: "{{body.user}}" } }
    body: { hi: "{{body.user}}", no: "{{query.no}}" }
matchers: [{ id: user, body: { fields: { user: a } }, response: ok }]
`,
    ],
    {},
    [{}],
  );
  const server = await startServer(engine, 0);
  await fetch(`${server.url}/login?tag=1&tag=2`, {
    method: "POST",
    headers: {
      authorization: "Bearer top-secret",
      cookie: "sid=top-secret",
      "content-type": "application/json",
    },
    body: '{"user":"a"}',
  });
  await fetch(`${server.url}/nope`);
  await server.close();
  return engine;
}

test("an entry has the request, the choice and the answer", async () => {
  const { log } = await exchange();
  const [login, nope] = log.entries;
  expect(login).toMatchObject({
    id: 1,
    method: "POST",
    path: "/login",
    query: [
      { name: "tag", value: "1" },
      { name: "tag", value: "2" },
    ],
    body: { text: '{"user":"a"}', size: 12, truncated: false },
    outcome: "matcher",
    mock: "login",
    matcher: "user",
    response: "ok",
    status: 200,
    responseBody: { text: '{"hi":"a","no":""}' },
    stateChange: { store: "cart", action: "add" },
    warnings: ["template {{query.no}} ไม่มีค่า"],
    durationMs: expect.any(Number),
    closedByClient: false,
  });
  expect(nope).toMatchObject({ outcome: "no-mock", status: 404 });
});

test("secret headers are hidden in the log and in the HAR", async () => {
  const { log } = await exchange();
  expect(JSON.stringify(log.entries)).not.toContain("top-secret");
  expect(JSON.stringify(log.toHar())).not.toContain("top-secret");
  expect(log.entries[0]?.headers).toContainEqual({
    name: "authorization",
    value: "***",
  });
});

const pairs = {
  type: "array",
  items: {
    type: "object",
    required: ["name", "value"],
    properties: { name: { type: "string" }, value: { type: "string" } },
  },
};
const number = { type: "number" };
const text = { type: "string" };
const harSchema = {
  type: "object",
  required: ["log"],
  properties: {
    log: {
      type: "object",
      required: ["version", "creator", "entries"],
      properties: {
        version: { const: "1.2" },
        creator: { type: "object", required: ["name", "version"] },
        entries: {
          type: "array",
          items: {
            type: "object",
            required: [
              "startedDateTime",
              "time",
              "request",
              "response",
              "cache",
              "timings",
            ],
            properties: {
              startedDateTime: { type: "string", pattern: "^\\d{4}-.*Z$" },
              time: { type: "number", minimum: 0 },
              request: {
                type: "object",
                required: [
                  "method",
                  "url",
                  "httpVersion",
                  "cookies",
                  "headers",
                  "queryString",
                  "headersSize",
                  "bodySize",
                ],
                properties: {
                  url: { type: "string", pattern: "^http://" },
                  headers: pairs,
                  queryString: pairs,
                  postData: { type: "object", required: ["mimeType", "text"] },
                },
              },
              response: {
                type: "object",
                required: [
                  "status",
                  "statusText",
                  "httpVersion",
                  "cookies",
                  "headers",
                  "content",
                  "redirectURL",
                  "headersSize",
                  "bodySize",
                ],
                properties: {
                  status: number,
                  headers: pairs,
                  redirectURL: text,
                  content: {
                    type: "object",
                    required: ["size", "mimeType"],
                    properties: { size: number, mimeType: text, text },
                  },
                },
              },
              timings: {
                type: "object",
                required: ["send", "wait", "receive"],
                properties: { send: number, wait: number, receive: number },
              },
            },
          },
        },
      },
    },
  },
};

test("the HAR has every field that HAR 1.2 requires", async () => {
  const { log } = await exchange();
  log.add(received(), { ...reply, fault: "reset" });
  const har = JSON.parse(JSON.stringify(log.toHar()));
  const check = new Ajv().compile(harSchema);
  expect(check(har), JSON.stringify(check.errors)).toBe(true);
  expect(har.log.entries).toHaveLength(3);
  expect(har.log.entries[0]).toMatchObject({
    request: { postData: { mimeType: "application/json" } },
    response: { status: 200, statusText: "OK", redirectURL: "/home" },
  });
  expect(har.log.entries[2].response.status).toBe(0);
});

test("only the last 1,000 are kept, and clearing empties the list", () => {
  const { log } = new MockEngine(project([]));
  for (let count = 0; count < 1005; count += 1) log.add(received(), reply);
  expect(log.entries).toHaveLength(1000);
  expect(log.entries[0]?.id).toBe(6);
  log.finish(1, { durationMs: 1, closedByClient: false });
  log.clear();
  expect(log.entries).toEqual([]);
});

test("listeners hear about new, finished and cleared entries", () => {
  const { log } = new MockEngine(project([]));
  const events: LogEvent[] = [];
  const unsubscribe = log.subscribe((event) => events.push(event));
  const id = log.add(received("/a?b"), reply);
  log.finish(id, { durationMs: 3, closedByClient: false });
  log.clear();
  unsubscribe();
  log.add(received(), reply);
  expect(events).toMatchObject([
    { type: "added", entry: { id, path: "/a" } },
    { type: "updated", entry: { id, durationMs: 3 } },
    { type: "cleared" },
  ]);
});
