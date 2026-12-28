import { expect, test, vi } from "vitest";
import * as answers from "../src/answers.js";
import { openControl } from "./open-api.js";

const chat = `schemaVersion: 2
id: chat
method: GET
url: /chat/:room
websocket: { connect: hello }
responses:
  hello: { messages: [{ body: "hello {{params.room}}" }] }
  pong: { messages: [{ body: pong }] }
matchers:
  - { id: ping, body: { regex: ping }, response: pong }
`;

async function openChat(options?: Parameters<typeof openControl>[1]) {
  const opened = await openControl({ "routes/chat.yaml": chat }, options);
  const join = async (room: string) => {
    const url = `${opened.server.url.replace("http", "ws")}/chat/${room}`;
    const socket = new WebSocket(url);
    const received: string[] = [];
    socket.addEventListener("message", ({ data }) => received.push(data));
    const closed = new Promise<number>((resolve) =>
      socket.addEventListener("close", ({ code }) => resolve(code)),
    );
    const got = (texts: string[]) =>
      vi.waitFor(() => expect(received).toEqual(texts));
    await got([`hello ${room}`]);
    return { socket, closed, got };
  };
  return { ...opened, join };
}

test("sends to every open connection of a mock, or to one", async () => {
  const { client, join } = await openChat();
  expect(await client.sendToSocket("chat", { body: "nobody" })).toEqual({
    sent: [],
  });
  const a = await join("a");
  const b = await join("b");
  const { connections } = await client.connections();
  expect(answers.connections.parse({ connections })).toMatchObject({
    connections: [
      { mock: "chat", url: "/chat/a" },
      { mock: "chat", url: "/chat/b" },
    ],
  });
  const [first, second] = connections.map(({ id }) => id);
  expect(await client.sendToSocket("chat", { response: "pong" })).toEqual({
    sent: [first, second],
  });
  await client.sendToSocket("chat", {
    connection: second,
    body: { to: "{{params.room}}" },
  });
  await a.got(["hello a", "pong"]);
  await b.got(["hello b", "pong", '{"to":"b"}']);
  const only = { connection: first, close: { code: 4000 } };
  await client.sendToSocket("chat", only);
  expect(await a.closed).toBe(4000);
  await vi.waitFor(async () =>
    expect((await client.connections()).connections).toHaveLength(1),
  );
  const unknown = await client.withSession("other").connections();
  expect(unknown.connections).toEqual([]);
});

test("shows the messages in the log, and one entry on its own", async () => {
  const { client, join } = await openChat();
  const { socket, got } = await join("a");
  socket.send("ping");
  await got(["hello a", "pong"]);
  await client.sendToSocket("chat", { fault: "timeout" });
  await join("b");
  const { entries } = answers.log.parse(await client.log({ before: 2 }));
  expect(entries).toMatchObject([
    {
      id: 1,
      status: 101,
      websocket: {
        count: 4,
        messages: [
          { from: "mock", response: "hello" },
          { from: "client", matcher: "ping", body: { text: "ping" } },
          { from: "mock", body: { text: "pong" } },
          { from: "mock", kind: "silent", outcome: "manual" },
        ],
      },
    },
  ]);
  const coverage = answers.coverage.parse(await client.coverage());
  expect(coverage.mocks.find(({ mock }) => mock === "chat")).toMatchObject({
    websocket: { connect: "hello" },
    wires: [
      { matcher: "ping", count: 1 },
      { matcher: null, when: "connect", response: "hello", count: 2 },
    ],
  });
});

test("tells what a connection or a message would match", async () => {
  const { client } = await openChat();
  const request = { method: "GET", url: "/chat/a" };
  const connected = await client.match({ ...request, websocket: "connect" });
  expect(answers.match.parse(connected)).toMatchObject({
    websocket: "connect",
    outcome: "default",
    response: "hello",
  });
  expect(
    await client.match({ ...request, websocket: "message", body: "x" }),
  ).toMatchObject({ outcome: "no-matcher", tried: [{ id: "ping" }] });
});

test.each([
  ["login", { response: "ok" }, "ROUTE_NOT_FOUND"],
  ["chat", { response: "nope" }, "RESPONSE_NOT_FOUND"],
  ["chat", { response: "pong", connection: 9 }, "CONNECTION_NOT_FOUND"],
  ["chat", {}, "INVALID_REQUEST"],
  ["chat", { body: "a", response: "pong" }, "INVALID_REQUEST"],
  ["chat", { close: { code: 1006 } }, "INVALID_REQUEST"],
])("refuses to send to %s %j", async (mock, message, code) => {
  const { client } = await openChat();
  await expect(client.sendToSocket(mock, message)).rejects.toMatchObject({
    code,
  });
});

test("does not send when it is read-only", async () => {
  const { client } = await openChat({ readOnly: true });
  await expect(
    client.sendToSocket("chat", { response: "pong" }),
  ).rejects.toMatchObject({ code: "READ_ONLY" });
});
