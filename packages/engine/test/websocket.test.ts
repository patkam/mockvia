import { once } from "node:events";
import { connect } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import {
  EngineError,
  type LogEntry,
  type MockServer,
  type MockServerOptions,
  mostLogEntries,
  startServer,
} from "../src/index.js";
import { mostLoggedMessages, mostLoggedText } from "../src/socket-log.js";
import { engineOf } from "./project.js";

const servers: MockServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serve(
  args: Parameters<typeof engineOf>,
  options: MockServerOptions = {},
) {
  const engine = engineOf(...args);
  const server = await startServer(engine, 0, options);
  servers.push(server);
  const open = (path: string, headers: Record<string, string> = {}) =>
    client(server.url.replace("http", "ws") + path, headers);
  const entry = () => engine.log.entries.at(-1) as LogEntry;
  return { engine, ...server, open, entry };
}

function client(url: string, headers: Record<string, string>) {
  const socket = new WebSocket(url, { headers });
  const received: unknown[] = [];
  const closed = new Promise<string>((resolve) =>
    socket.on("close", (code, reason) => resolve(`${code} ${reason}`)),
  );
  const refused = new Promise<{
    status: number | undefined;
    match: unknown;
    body: string;
  }>((resolve) =>
    socket.on("unexpected-response", async (_request, response) => {
      let body = "";
      for await (const chunk of response) body += chunk;
      const match = response.headers["x-mockvia-match"];
      resolve({ status: response.statusCode, match, body });
    }),
  );
  const accepted = once(socket, "upgrade").then(
    ([response]) => response.headers["x-mockvia-match"],
  );
  accepted.catch(() => undefined);
  socket.on("error", () => undefined);
  socket.on("message", (data) => {
    const text = data.toString();
    received.push(/^[[{]/.test(text) ? JSON.parse(text) : text);
  });
  const got = (count: number) =>
    vi.waitFor(() => {
      expect(received.length).toBeGreaterThanOrEqual(count);
      return received;
    }, 5000);
  const send = (value: unknown) =>
    socket.send(typeof value === "string" ? value : JSON.stringify(value));
  return { socket, received, closed, refused, accepted, got, send };
}

const orderStatus = `
schemaVersion: 2
id: order-status
method: GET
url: /ws/orders/:id
state: cart
websocket: { connect: updates }
default: unknown
responses:
  updates:
    messages:
      - body: { id: "{{params.id}}", status: pending }
      - body: { id: "{{params.id}}", status: shipped, count: "{{state.cart.count}}" }
        delayMs: 60
  added:
    state: { add: "{{body.item}}" }
    messages: [{ body: "added {{body.item.id}} {{body.nothing}}" }]
  unknown: { messages: [{ body: { error: "{{body}}" } }] }
  refuse: { messages: [{ close: { code: 4401, reason: no token } }] }
  bye: { messages: [{ body: bye }, { close: {} }] }
  cut: { messages: [{ fault: reset }] }
  silent: { messages: [{ fault: timeout }] }
matchers:
  - { id: no-token, when: connect, query: { token: { exists: false } }, response: refuse }
  - { id: add, body: { fields: { type: add } }, response: added }
  - { id: leave, body: { regex: bye }, response: bye }
  - { id: cut-me, body: { regex: cut }, response: cut }
  - { id: hush, body: { regex: hush }, response: silent }
`;
const shop: Parameters<typeof engineOf> = [
  [orderStatus],
  {},
  [{ name: "cart" }],
];

describe("a connection", () => {
  test("gets the messages of the connect response in order", async () => {
    const { open, entry } = await serve(shop);
    const page = open("/ws/orders/7?token=a");
    expect(await page.accepted).toBe("order-status; default; response=updates");
    const started = performance.now();
    expect(await page.got(2)).toEqual([
      { id: 7, status: "pending" },
      { id: 7, status: "shipped", count: 0 },
    ]);
    expect(performance.now() - started).toBeGreaterThan(30);
    expect(entry()).toMatchObject({
      method: "GET",
      status: 101,
      outcome: "default",
      response: "updates",
      websocket: {
        count: 2,
        messages: [
          { from: "mock", kind: "message", response: "updates" },
          { from: "mock", when: "connect", outcome: "default" },
        ],
      },
    });
    expect(entry().durationMs).toBeUndefined();
    page.socket.close(4000, "done");
    await vi.waitFor(() =>
      expect(entry().websocket?.closed).toEqual({
        code: 4000,
        reason: "done",
        by: "client",
      }),
    );
    expect(entry().durationMs).toBeGreaterThan(0);
  });

  test("is checked against the query and closed with the set code", async () => {
    const { open, entry } = await serve(shop);
    const page = open("/ws/orders/7");
    expect(await page.closed).toBe("4401 no token");
    await vi.waitFor(() =>
      expect(entry()).toMatchObject({
        matcher: "no-token",
        response: "refuse",
        websocket: {
          messages: [{ from: "mock", kind: "close", code: 4401 }],
          closed: { code: 4401, by: "mock" },
        },
      }),
    );
  });

  test("gets replies made from the messages it sends", async () => {
    const { engine, open, entry } = await serve(shop);
    const page = open("/ws/orders/7?token=a", { cookie: "mockvia_session=s1" });
    await page.got(2);
    page.send({ type: "add", item: { id: "tea" } });
    expect((await page.got(3))[2]).toBe("added tea ");
    page.send({ type: "other" });
    expect((await page.got(4))[3]).toEqual({ error: { type: "other" } });
    page.send("bye");
    expect(await page.closed).toBe("1000 ");
    expect(engine.use("s1").readState("cart")).toEqual([{ id: "tea" }]);
    expect(engine.shared.readState("cart")).toEqual([]);
    expect(entry().session).toBe("s1");
    const { messages = [] } = entry().websocket ?? {};
    expect(messages[2]).toMatchObject({
      from: "client",
      outcome: "matcher",
      matcher: "add",
      response: "added",
      stateChange: { store: "cart", action: "add", key: "tea" },
      tried: [{ id: "add", matched: true }],
    });
    expect(messages[3]).toMatchObject({
      from: "mock",
      body: { text: "added tea " },
      warnings: ["template {{body.nothing}} ไม่มีค่า"],
    });
    expect(engine.use("s1").coverage.mocks[0]?.wires).toEqual([
      { matcher: "no-token", when: "connect", response: "refuse", count: 0 },
      { matcher: "add", response: "added", count: 1 },
      { matcher: "leave", response: "bye", count: 1 },
      { matcher: "cut-me", response: "cut", count: 0 },
      { matcher: "hush", response: "silent", count: 0 },
      { matcher: null, when: "connect", response: "updates", count: 1 },
      { matcher: null, response: "unknown", count: 1 },
    ]);
  });

  test("can be cut or left without replies", async () => {
    const { engine, open, entry } = await serve(shop);
    const cut = open("/ws/orders/7?token=a");
    await cut.got(2);
    cut.send("cut");
    expect(await cut.closed).toBe("1006 ");
    await vi.waitFor(() =>
      expect(entry().websocket?.closed).toEqual({
        code: 1006,
        reason: "",
        by: "mock",
      }),
    );
    const quiet = open("/ws/orders/7?token=a");
    await quiet.got(2);
    quiet.send("hush");
    quiet.send("bye");
    await vi.waitFor(() => expect(entry().websocket?.count).toBe(5));
    await sleep(50);
    expect(quiet.received).toHaveLength(2);
    expect(quiet.socket.readyState).toBe(WebSocket.OPEN);
    engine.sockets.send("order-status", { response: "bye" });
    expect(await quiet.closed).toBe("1000 ");
    expect(quiet.received[2]).toBe("bye");
  });

  test("stays open when nothing matches", async () => {
    const { engine, open, entry } = await serve([
      ["id: chat\nmethod: GET\nurl: /chat\nwebsocket: {}\nresponses: {}\n"],
    ]);
    const page = open("/chat");
    expect(await page.accepted).toBe("chat; connected");
    page.socket.send(Buffer.from("hello"));
    await vi.waitFor(() =>
      expect(entry()).toMatchObject({
        outcome: "connected",
        websocket: {
          messages: [
            { from: "client", outcome: "no-matcher", body: { text: "hello" } },
          ],
        },
      }),
    );
    expect(engine.shared.coverage.mocks[0]?.wires).toEqual([]);
  });

  test("follows overrides when it opens and when it sends", async () => {
    const { engine, open } = await serve(shop);
    engine.shared.setOverride("order-status", "unknown");
    const page = open("/ws/orders/7");
    await page.got(1);
    page.send("bye");
    expect(await page.got(2)).toEqual([{ error: "" }, { error: "bye" }]);
  });

  test("shows state errors as warnings", async () => {
    const { open, entry } = await serve(shop);
    const page = open("/ws/orders/7?token=a");
    await page.got(2);
    page.send({ type: "add", item: "tea" });
    await vi.waitFor(() =>
      expect(entry().websocket?.messages[2]?.warnings).toHaveLength(1),
    );
    expect(page.received).toHaveLength(2);
  });
});

describe("sending by hand", () => {
  test("reaches every connection, one session or one connection", async () => {
    const { engine, open } = await serve(shop);
    const first = open("/ws/orders/1?token=a");
    await first.got(2);
    const second = open("/ws/orders/2?token=a", { "x-mockvia-session": "s2" });
    await second.got(2);
    const [one, two] = engine.sockets.list();
    expect(one).toMatchObject({
      mock: "order-status",
      url: "/ws/orders/1?token=a",
    });
    expect(engine.sockets.list("s2")).toEqual([two]);
    const say = (text: string) => ({
      response: { messages: [{ body: `${text} {{params.id}}` }] },
    });
    const send = (options: Parameters<typeof engine.sockets.send>[1]) =>
      engine.sockets.send("order-status", options);
    expect(send(say("all"))).toEqual([one?.id, two?.id]);
    expect(send({ ...say("s2"), session: "s2" })).toEqual([two?.id]);
    expect(send({ ...say("one"), connection: one?.id })).toEqual([one?.id]);
    expect((await first.got(4)).slice(2)).toEqual(["all 1", "one 1"]);
    expect((await second.got(4)).slice(2)).toEqual(["all 2", "s2 2"]);
    const { messages = [] } = engine.log.entries[0]?.websocket ?? {};
    expect(messages.at(-1)).toMatchObject({ from: "mock", outcome: "manual" });
    first.socket.close();
    await vi.waitFor(() => expect(engine.sockets.list()).toEqual([two]));
  });

  test("explains a wrong mock, response or connection", async () => {
    const plain = "id: a\nmethod: GET\nurl: /a\nresponses: {}\n";
    const { engine } = await serve([
      [orderStatus, plain],
      {},
      [{ name: "cart" }],
    ]);
    const send = (id: string, response: string, connection?: number) => () =>
      engine.sockets.send(id, { response, connection });
    expect(send("a", "bye")).toThrow(
      'ไม่มี mock ของ WebSocket "a" ที่มีคือ order-status',
    );
    expect(send("order-status", "by")).toThrow('หมายถึง "bye" ใช่ไหม');
    expect(send("order-status", "bye", 9)).toThrow(EngineError);
    expect(send("order-status", "bye")()).toEqual([]);
  });
});

describe("the handshake", () => {
  const plain =
    "id: a\nmethod: GET\nurl: /ws/orders/:id\nresponses: { ok: { body: plain } }\ndefault: ok\n";

  test("is refused without a WebSocket mock, and plain GET is not", async () => {
    const { url, open, entry } = await serve([[plain]]);
    const { status, match, body } = await open("/ws/orders/7").refused;
    expect([status, match]).toEqual([404, "none"]);
    expect(JSON.parse(body).error.message).toContain("mock ของ WebSocket");
    expect(entry()).toMatchObject({
      status: 404,
      outcome: "no-mock",
      websocket: { messages: [] },
    });
    expect(await (await fetch(`${url}/ws/orders/7`)).text()).toBe("plain");
  });

  test("is what a WebSocket mock needs", async () => {
    const { engine, url } = await serve(shop);
    const response = await fetch(`${url}/ws/orders/7`);
    expect(response.status).toBe(404);
    const { error } = (await response.json()) as { error: Error };
    expect(error.message).toContain("ws://");
    expect(engine.hasMockFor("GET", "/ws/orders/7")).toBe(false);
  });

  test("needs the token of the server", async () => {
    const { open, entry } = await serve(shop, { token: "secret" });
    const { status, match } = await open("/ws/orders/7?token=a").refused;
    expect([status, match]).toEqual([401, "unauthorized"]);
    expect(entry()).toBeUndefined();
    const page = open("/ws/orders/7?token=a", { "x-mockvia-token": "secret" });
    await page.got(1);
  });

  test("follows cors, and pages of the same host may always connect", async () => {
    const { url, open, entry } = await serve([
      [orderStatus],
      { cors: ["http://shop.test"], matchHeader: false },
      [{ name: "cart" }],
    ]);
    const path = "/ws/orders/7?token=a";
    const { status, match } = await open(path, { origin: "http://x.test" })
      .refused;
    expect([status, match]).toEqual([403, undefined]);
    expect(entry().warnings[0]).toContain("http://x.test");
    expect((await open(path, { origin: "null" }).refused).status).toBe(403);
    const page = open(path, { origin: "http://shop.test" });
    expect(await page.accepted).toBeUndefined();
    await open(path, { origin: url }).got(1);
  });

  test("of another protocol is answered as plain HTTP", async () => {
    const { port, entry } = await serve([
      [
        'id: a\nmethod: POST\nurl: /a\nresponses: { ok: { body: "{{body.x}}" } }\ndefault: ok\n',
      ],
    ]);
    const socket = connect(port, "127.0.0.1");
    const body = '{"x":"long enough"}';
    socket.write(
      `POST /a HTTP/1.1\r\nHost: a\r\nConnection: Upgrade, HTTP2-Settings\r\nUpgrade: h2c\r\nHTTP2-Settings: AAMAAABk\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 5)}`,
    );
    await sleep(20);
    socket.write(body.slice(5));
    let text = "";
    socket.on("data", (data) => {
      text += data;
    });
    await vi.waitFor(() => expect(text).toMatch(/200 OK.*long enough$/s));
    socket.write("GET /b HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n");
    await once(socket, "close");
    expect(text).toContain("404 Not Found");
    expect(entry().path).toBe("/b");
  });

  test("ends when the server closes, even if the client does not answer", async () => {
    const { open, close } = await serve(shop);
    const polite = open("/ws/orders/7?token=a");
    const rude = open("/ws/orders/7?token=a");
    await Promise.all([polite.got(1), rude.got(1)]);
    rude.socket.pause();
    await close();
    expect(await polite.closed).toBe("1001 ");
  });
});

describe("the log of a connection", () => {
  test("keeps the latest messages and drops the oldest", async () => {
    const { engine, open, entry } = await serve([
      ["id: chat\nmethod: GET\nurl: /chat\nwebsocket: {}\nresponses: {}\n"],
    ]);
    const page = open("/chat");
    await page.accepted;
    const events: string[] = [];
    engine.log.subscribe(({ type }) => events.push(type));
    const sent = mostLoggedMessages + 5;
    for (let count = 1; count <= sent; count += 1) page.send(`m${count}`);
    await vi.waitFor(() => expect(entry().websocket?.count).toBe(sent));
    const { messages = [] } = entry().websocket ?? {};
    expect(messages).toHaveLength(mostLoggedMessages);
    expect(messages.at(-1)?.body?.text).toBe(`m${sent}`);
    await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
    expect(events.length).toBeLessThan(sent);
    const large = "x".repeat(60_000);
    for (let count = 1; count <= 20; count += 1) page.send(large);
    await vi.waitFor(() => expect(entry().websocket?.count).toBe(sent + 20));
    const size = (entry().websocket?.messages ?? []).reduce(
      (total, { body }) => total + (body?.text.length ?? 0),
      0,
    );
    expect(size).toBeLessThanOrEqual(mostLoggedText);
  });

  test("stays while it is open, also when the log is cleared", async () => {
    const { engine, open } = await serve(shop);
    const page = open("/ws/orders/7?token=a");
    await page.got(2);
    for (let count = 0; count < mostLogEntries; count += 1) {
      engine.log.add(
        {
          method: "GET",
          url: "/",
          headers: [],
          body: Buffer.of(),
          bodySize: 0,
        },
        {
          status: 200,
          headers: [],
          body: undefined,
          fault: undefined,
          stateChange: undefined,
          warnings: [],
        },
      );
    }
    expect(engine.log.entries).toHaveLength(mostLogEntries);
    expect(engine.log.entries[0]?.websocket?.count).toBe(2);
    const events: string[] = [];
    engine.log.subscribe(({ type }) => events.push(type));
    engine.log.clear();
    expect(events).toEqual(["cleared", "added"]);
    expect(engine.log.entries).toMatchObject([
      { websocket: { messages: [], count: 0 } },
    ]);
    page.send("bye");
    await page.closed;
    await vi.waitFor(() =>
      expect(engine.log.entries[0]?.websocket?.closed?.code).toBe(1000),
    );
    engine.log.clear();
    expect(engine.log.entries).toEqual([]);
  });

  test("is in the HAR export", async () => {
    const { engine, open } = await serve(shop);
    const page = open("/ws/orders/7?token=a");
    await page.got(2);
    page.send("bye");
    await page.closed;
    const [entry] = engine.log.toHar().log.entries;
    expect(entry).toMatchObject({
      response: { status: 101 },
      _resourceType: "websocket",
      _webSocketMessages: [
        { type: "receive", opcode: 1, data: '{"id":7,"status":"pending"}' },
        { type: "receive" },
        { type: "send", data: "bye" },
        { type: "receive", data: "bye" },
      ],
    });
  });
});

describe("the preview", () => {
  test("shows what a connection or a message would get", async () => {
    const { engine } = await serve(shop);
    const request = { method: "GET", url: "/ws/orders/7?token=a" };
    expect(engine.preview({ ...request, websocket: "connect" })).toMatchObject({
      status: 101,
      match: { response: "updates", websocket: "connect" },
      messages: [
        { kind: "message", delayMs: 0, text: '{"id":7,"status":"pending"}' },
        { kind: "message", delayMs: 60 },
      ],
    });
    const item = { type: "add", item: { id: "tea" } };
    const body = JSON.stringify(item);
    expect(
      engine.preview({ ...request, websocket: "message", body }),
    ).toMatchObject({
      match: { matcher: "add" },
      messages: [{ text: "added tea " }],
      stateChange: { key: "tea" },
      warnings: ["template {{body.nothing}} ไม่มีค่า"],
    });
    expect(engine.shared.readState("cart")).toEqual([]);
    expect(
      engine.preview({ method: "GET", url: "/no", websocket: "connect" }),
    ).toMatchObject({ status: 404 });
  });
});
