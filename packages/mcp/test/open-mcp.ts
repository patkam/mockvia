import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startControlApi } from "@mockvia/control-api";
import { ControlClient } from "@mockvia/control-client";
import { startProject } from "@mockvia/engine";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach } from "vitest";
import { createServer, type McpOptions } from "../src/index.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

const nobody = "http://127.0.0.1:1";

export async function shopCopy() {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-mcp-"));
  cleanups.push(() =>
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
  );
  const example = new URL("../../../examples/shop-demo", import.meta.url);
  await cp(fileURLToPath(example), folder, { recursive: true });
  return folder;
}

export async function serve(folder: string, readOnly = false) {
  const server = await startProject(folder, {
    settings: { port: 0, controlPort: 0 },
    isWatched: false,
  });
  cleanups.push(server.close);
  const control = await startControlApi(
    {
      engine: server.engine,
      mockServer: server,
      version: "1",
      problems: () => [],
      reload: async () => ({ warnings: await server.reload() }),
    },
    undefined,
    { readOnly },
  );
  cleanups.push(control.close);
  return { url: server.url, control: control.url };
}

export async function openMcp(
  folder: string,
  {
    control = nobody,
    ...options
  }: Partial<McpOptions> & { control?: string } = {},
) {
  const logProblems: string[] = [];
  const server = createServer({
    folder,
    version: "1",
    connect: async () => new ControlClient(control),
    onLogProblem: ({ message }) => logProblems.push(message),
    ...options,
  });
  const client = new Client({ name: "test", version: "1" });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(far), client.connect(near)]);
  cleanups.push(() => client.close());
  const ask = async (name: string, input: Record<string, unknown> = {}) => {
    const { content, isError = false } = await client.callTool({
      name,
      arguments: input,
    });
    const [part] = content;
    if (part?.type !== "text") throw new Error("no text");
    return { text: part.text, isError };
  };
  const call = async (name: string, input?: Record<string, unknown>) => {
    const { text, isError } = await ask(name, input);
    if (isError) throw new Error(text);
    return text;
  };
  const read = async (name: string, input?: Record<string, unknown>) =>
    JSON.parse(await call(name, input));
  const refusal = async (name: string, input?: Record<string, unknown>) => {
    const { text, isError } = await ask(name, input);
    if (!isError) throw new Error(`${name} worked: ${text}`);
    return text;
  };
  return { client, call, read, refusal, logProblems };
}

export const fileIn = (folder: string) => ({
  text: (name: string) => readFile(join(folder, name), "utf8"),
  write: (name: string, text: string) => writeFile(join(folder, name), text),
});
