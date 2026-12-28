import { once } from "node:events";
import { createServer } from "node:net";
import { startControlApi } from "@mockvia/control-api";
import { startProject } from "@mockvia/engine";
import type { ParamsOf } from "@mockvia/protocol";
import { parseMock } from "@mockvia/schema";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { folder, openHost } from "./open-host.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

const chat = `id: chat
schemaVersion: 2
method: GET
url: /chat
websocket: { connect: hello }
responses:
  hello: { messages: [{ body: hello }] }
  bye: { messages: [{ body: bye }, { close: {} }] }
`;
const freePort = async () => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  server.close();
  await once(server, "close");
  return port;
};

const files = {
  "mockvia.yaml": "name: chat\n",
  "routes/chat.yaml": chat,
};

function open(url: string) {
  const socket = new WebSocket(`${url.replace("http", "ws")}/chat`);
  cleanups.push(() => socket.terminate());
  const received: string[] = [];
  socket.on("message", (data) => received.push(data.toString()));
  const got = (texts: string[]) =>
    vi.waitFor(() => expect(received).toEqual(texts));
  return { got };
}

type Host = Awaited<ReturnType<typeof openHost>>;

async function sendsByHand(
  { client }: Pick<Host, "client">,
  path: string,
  url: string,
) {
  const send = (rest: Omit<ParamsOf<"socket.send">, "path" | "mock">) =>
    client.call("socket.send", { path, mock: "chat", ...rest });
  const first = open(url);
  await first.got(["hello"]);
  const second = open(url);
  await second.got(["hello"]);
  const entries = await client.call("log.read", { path });
  const [one, two] = entries.map(({ id }) => id);
  expect(await send({ connection: null, message: { body: "all" } })).toEqual([
    one,
    two,
  ]);
  const bye = { response: "bye" };
  expect(await send({ connection: one as number, message: bye })).toEqual([
    one,
  ]);
  await first.got(["hello", "all", "bye"]);
  await second.got(["hello", "all"]);
  await vi.waitFor(async () => {
    const log = await client.call("log.read", { path });
    expect(log).toHaveLength(2);
    expect(log[0]?.websocket?.closed).toMatchObject({ by: "mock" });
    expect(log[0]?.websocket?.count).toBe(4);
    expect(log[1]?.websocket?.closed).toBeUndefined();
  });
}

it("sends by hand to the connections of a project", async () => {
  const [port, controlPort] = [await freePort(), await freePort()];
  const path = await folder({
    ...files,
    "mockvia.yaml": `name: chat\nport: ${port}\ncontrolPort: ${controlPort}\n`,
  });
  const host = await openHost();
  await host.client.call("server.start", { path });
  const { server } = await host.ready(path);
  await sendsByHand(host, path, server?.url as string);
});

it("sends by hand on a deployed server", async () => {
  const team = await startProject(await folder(files), {
    settings: { port: 0 },
    isWatched: false,
  });
  cleanups.push(team.close);
  const { engine } = team;
  const control = await startControlApi(
    {
      engine,
      mockServer: team,
      version: "1.2.3",
      problems: () => [],
      reload: async () => ({ warnings: [] }),
    },
    0,
    { token: "a-token-for-the-team" },
  );
  cleanups.push(control.close);
  const host = await openHost();
  const { url: path } = control;
  await host.client.call("remote.open", {
    path,
    token: "a-token-for-the-team",
  });
  await sendsByHand(host, path, team.url);
});

it("tests an unsaved mock as a connection", async () => {
  const path = await folder(files);
  const { client } = await openHost();
  await client.call("project.read", { path });
  const { mock } = parseMock("chat.yaml", chat.replace("hello }]", "hi }]"));
  const reply = await client.call("mock.test", {
    path,
    mock,
    previousId: "chat",
    request: {
      websocket: "connect",
      method: "GET",
      url: "/chat",
      headers: {},
      body: "",
    },
  });
  expect(reply.messages).toEqual([{ kind: "message", text: "hi", delayMs: 0 }]);
});
