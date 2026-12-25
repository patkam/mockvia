import { timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import {
  type EngineEvent,
  isMethod,
  type MethodHandlers,
  methodParams,
  type RpcNotification,
  type RpcResponse,
  subprotocol,
  tokenIn,
} from "@mockvia/protocol";
import { WebSocketServer } from "ws";
import { z } from "zod";
import { toFailure } from "./failures.js";

const host = "127.0.0.1";
const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.int(),
  method: z.string(),
  params: z.unknown().optional(),
});

export interface EngineServer {
  port: number;
  close(): Promise<void>;
}

export interface Host {
  handlers: MethodHandlers;
  close(): Promise<void>;
}

function sameToken(expected: string, given: string | undefined): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(given ?? "");
  return left.length === right.length && timingSafeEqual(left, right);
}

async function answer(
  handlers: MethodHandlers,
  text: string,
): Promise<RpcResponse> {
  let id: number | null = null;
  try {
    const request = requestSchema.parse(JSON.parse(text));
    id = request.id;
    const { method } = request;
    if (!isMethod(method)) throw new z.ZodError([]);
    const params = methodParams[method].parse(request.params ?? {});
    const handle = handlers[method] as (value: unknown) => Promise<unknown>;
    return { jsonrpc: "2.0", id, result: await handle(params) };
  } catch (error) {
    return { jsonrpc: "2.0", id, error: toFailure(error) };
  }
}

export async function startServer(
  token: string,
  createHost: (send: (event: EngineEvent) => void) => Host,
): Promise<EngineServer> {
  if (token === "") throw new Error("a token is required");
  const server = new WebSocketServer({
    host,
    port: 0,
    verifyClient: ({
      req,
    }: {
      req: { headers: NodeJS.Dict<string | string[]> };
    }) =>
      sameToken(token, tokenIn(String(req.headers["sec-websocket-protocol"]))),
    handleProtocols: () => subprotocol,
  });
  const { handlers, close } = createHost((event) => {
    const message: RpcNotification = {
      jsonrpc: "2.0",
      method: "event",
      params: event,
    };
    const text = JSON.stringify(message);
    for (const client of server.clients) client.send(text);
  });
  server.on("connection", (socket) => {
    socket.on("message", async (data) => {
      socket.send(JSON.stringify(await answer(handlers, String(data))));
    });
  });
  await once(server, "listening");
  return {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      for (const client of server.clients) client.terminate();
      server.close();
      await once(server, "close");
      await close();
    },
  };
}
