import { once } from "node:events";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, vi } from "vitest";
import { run } from "../src/run.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

export async function shopCopy() {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-cli-"));
  cleanups.push(() =>
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
  );
  const example = new URL("../../../examples/shop-demo", import.meta.url);
  await cp(fileURLToPath(example), folder, { recursive: true });
  return folder;
}

export async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export function cliIn(
  folder: string,
  untilStopped: () => Promise<void> = async () => {},
  env: Record<string, string> = {},
) {
  const input = new PassThrough();
  const output = new PassThrough();
  const out: string[] = [];
  const errors: string[] = [];
  const start = (...args: string[]) =>
    run(args, {
      folder,
      env,
      input,
      output,
      print: (line) => out.push(line),
      printError: (line) => errors.push(line),
      untilStopped,
    });
  const mockvia = async (...args: string[]) => {
    out.length = 0;
    errors.length = 0;
    const code = await start(...args);
    return { code, out: out.join("\n"), errors: errors.join("\n") };
  };
  return { out, errors, input, output, start, mockvia };
}

export async function serveShop(
  options: string[] = [],
  env: Record<string, string> = {},
) {
  const folder = await shopCopy();
  let stop = () => {};
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  const server = cliIn(folder, () => stopped, env);
  const running = server.start(
    ...["serve", "--port", "0", "--control-port", "0", ...options],
  );
  cleanups.push(async () => {
    stop();
    await running;
  });
  const urls = await vi.waitFor(
    () => {
      const found = server.out.join("\n").match(/http:\/\/\S+/g);
      if (found?.length !== 2) {
        throw new Error(
          server.errors.join("\n") || "the server has not started",
        );
      }
      return found as [string, string];
    },
    { timeout: 15_000 },
  );
  const [url, control] = urls;
  const client = cliIn(folder);
  const mockvia = (...args: string[]) =>
    client.mockvia(...args, "--url", control);
  const send = (path: string, body: unknown) =>
    fetch(`${url}${path}`, { method: "POST", body: JSON.stringify(body) });
  return { folder, url, control, mockvia, send, server, stop, running };
}
