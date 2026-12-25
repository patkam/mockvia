import { once } from "node:events";
import { subprotocolsOf } from "@mockvia/protocol";
import { expect, it } from "vitest";
import { WebSocket } from "ws";
import { createHandlers } from "../src/handlers.js";
import { startServer } from "../src/server.js";
import { openHost } from "./open-host.js";

it("lets in only those who know the token", async () => {
  const { server } = await openHost();
  for (const protocols of [subprotocolsOf("wrong"), []]) {
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`, protocols);
    const [error] = await once(socket, "error");
    expect(String(error)).toContain("401");
  }
  await expect(
    startServer("", (send) => createHandlers("1", send)),
  ).rejects.toThrow("token");
});

it("explains requests that it cannot read", async () => {
  const { server, client } = await openHost();
  expect(await client.call("engine.info", {})).toEqual({ version: "9.9.9" });
  const socket = new WebSocket(
    `ws://127.0.0.1:${server.port}`,
    subprotocolsOf("secret"),
  );
  await once(socket, "open");
  for (const text of [
    "{",
    '{ "jsonrpc": "2.0", "id": 1, "method": "nothing" }',
    '{ "jsonrpc": "2.0", "id": 1, "method": "project.read" }',
  ]) {
    socket.send(text);
    const [data] = await once(socket, "message");
    expect(JSON.parse(String(data)).error.data.reason).toBe("invalidRequest");
  }
  socket.close();
});
