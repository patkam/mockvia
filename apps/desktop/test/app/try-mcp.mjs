import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const messages = [
  {
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "try-app", version: "1" },
    },
  },
  { method: "notifications/initialized" },
  {
    id: 2,
    method: "tools/call",
    params: { name: "list_mocks", arguments: {} },
  },
];

export async function tryMcp(setup, env) {
  const { command, args } = JSON.parse(setup).mcpServers.mockvia;
  const server = spawn(command, args, {
    env,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const timer = setTimeout(() => server.kill(), 30_000);
  try {
    for (const message of messages) {
      server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    }
    for await (const line of createInterface({ input: server.stdout })) {
      const { id, result } = JSON.parse(line);
      if (id === 2) return JSON.parse(result.content[0].text);
    }
    throw new Error("the MCP server ended without an answer");
  } finally {
    clearTimeout(timer);
    server.stdin.end();
  }
}
