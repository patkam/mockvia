import type { Readable, Writable } from "node:stream";
import {
  StdioServerTransport,
  serveStdio,
} from "@modelcontextprotocol/server/stdio";
import { createServer, type McpOptions } from "./server.js";

export interface McpStreams {
  input: Readable;
  output: Writable;
}

export async function serveMcp(
  options: McpOptions,
  { input, output }: McpStreams,
  stopped: Promise<void>,
): Promise<void> {
  const clientGone = new Promise<void>((resolve) => {
    const finish = () => resolve();
    input.once("end", finish);
    input.once("close", finish);
    output.once("error", finish);
  });
  const { close } = serveStdio(() => createServer(options), {
    transport: new StdioServerTransport(input, output),
  });
  await Promise.race([clientGone, stopped]);
  await close();
}
