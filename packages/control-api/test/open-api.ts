import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ControlClient } from "@mockvia/control-client";
import { startProject } from "@mockvia/engine";
import type { Diagnostic } from "@mockvia/schema";
import { afterEach } from "vitest";
import {
  type ControlChange,
  type ControlledProject,
  type ControlOptions,
  startControlApi,
} from "../src/index.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

export const files = {
  "mockvia.yaml": `name: shop
presets:
  ระบบล่ม: { login: down, cart: down }
`,
  "routes/login.yaml": `id: login
method: POST
url: /login
default: failed
responses:
  ok: { body: { token: abc } }
  failed: { status: 401 }
  down: { status: 500 }
matchers:
  - id: right
    body: { fields: { username: user, password: "1234" } }
    response: ok
`,
  "routes/cart.yaml": `id: cart
method: POST
url: /cart
state: cart
default: added
responses:
  added: { state: { add: "{{body}}" } }
  down: { status: 500 }
`,
  "state/cart.json": '[{ "id": "a" }]',
};

export async function openControl(
  changes: Record<string, string> = {},
  options: ControlOptions = {},
  parts: Partial<ControlledProject> = {},
) {
  const folder = await realpath(await mkdtemp(join(tmpdir(), "mockvia-")));
  cleanups.push(() =>
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
  );
  for (const [path, text] of Object.entries({ ...files, ...changes })) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  const server = await startProject(folder, { settings: { port: 0 } });
  cleanups.push(server.close);
  const heard: ControlChange[] = [];
  const problems: Diagnostic[] = [];
  const control = await startControlApi(
    {
      engine: server.engine,
      mockServer: server,
      version: "9.9.9",
      problems: () => problems,
      onChange: (change) => heard.push(change),
      reload: async () => ({ warnings: await server.reload() }),
      ...parts,
    },
    0,
    options,
  );
  cleanups.push(control.close);
  const send = (path: string, body: unknown) =>
    fetch(`${server.url}${path}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  const ask = (path: string, init?: RequestInit) =>
    fetch(`${control.url}/__mockvia/${path}`, init);
  const client = new ControlClient(control.url, undefined, options.token);
  return { folder, server, control, client, heard, problems, send, ask };
}
