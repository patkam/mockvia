import { spawn } from "node:child_process";
import { once } from "node:events";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import { cliIn, serveShop, shopCopy } from "./open-cli.js";

const program = fileURLToPath(new URL("../dist/main.js", import.meta.url));

const open = () => new Promise<void>(() => {});

const messages = (tool: string, input: object = {}) =>
  [
    {
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
    },
    { method: "notifications/initialized" },
    { id: 2, method: "tools/call", params: { name: tool, arguments: input } },
  ].map((message) => JSON.stringify({ jsonrpc: "2.0", ...message }));

async function answersFrom(output: Readable, count: number) {
  let text = "";
  output.on("data", (chunk) => {
    text += chunk;
  });
  return vi.waitFor(
    () => {
      const lines = text.trim().split("\n");
      expect(lines).toHaveLength(count);
      return lines.map((line) => JSON.parse(line));
    },
    { timeout: 15_000 },
  );
}

it("serves MCP for a folder and controls its mock server", async () => {
  const { folder, control } = await serveShop();
  const { input, output, errors, start } = cliIn("/", open);
  const running = start("mcp", folder, "--url", control);
  const override = { mock: "get-cart", response: "error-500" };
  for (const line of messages("set_override", override)) {
    input.write(`${line}\n`);
  }
  const [, answer] = await answersFrom(output, 2);
  expect(answer).toMatchObject({
    id: 2,
    result: { content: [{ text: expect.stringContaining("error-500") }] },
  });
  input.end();
  expect(await running).toBe(0);
  expect(errors).toEqual([]);
});

it("refuses a control API on another computer", async () => {
  const { mockvia } = cliIn(await shopCopy());
  const { code, errors } = await mockvia(
    "mcp",
    "--url",
    "http://10.0.0.5:4100",
  );
  expect(code).toBe(2);
  expect(errors).toContain("บนเครื่องนี้เท่านั้น");
});

it("tells when a command cannot be logged", async () => {
  const { input, output, errors, start } = cliIn("/nowhere-at-all", open);
  const running = start("mcp");
  for (const line of messages("list_mocks")) input.write(`${line}\n`);
  await answersFrom(output, 2);
  input.end();
  await running;
  expect(errors.join()).toContain("บันทึกคำสั่งของ Claude ไม่ได้");
});

it("prints only the protocol, and ends with its client", async () => {
  const child = spawn(process.execPath, [program, "mcp", "--read-only"], {
    cwd: await shopCopy(),
    stdio: ["pipe", "pipe", "inherit"],
  });
  for (const line of messages("list_mocks")) child.stdin.write(`${line}\n`);
  const answers = await answersFrom(child.stdout, 2);
  expect(answers.map(({ id }) => id)).toEqual([1, 2]);
  expect(answers[1].result.content[0].text).toContain("shop-demo");
  child.stdin.end();
  expect(await once(child, "exit")).toEqual([0, null]);
});

it.skipIf(process.platform === "win32")("ends when it is stopped", async () => {
  const child = spawn(process.execPath, [program, "mcp"], {
    cwd: await shopCopy(),
    stdio: ["pipe", "pipe", "inherit"],
  });
  const [hello] = messages("list_mocks");
  child.stdin.write(`${hello}\n`);
  await once(child.stdout, "data");
  child.kill("SIGTERM");
  expect(await once(child, "exit")).toEqual([0, null]);
});
