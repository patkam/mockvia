import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  EngineClient,
  type EngineEvent,
  type EngineSocket,
  type ReadyProject,
  subprotocolsOf,
} from "@mockvia/protocol";
import { afterEach } from "vitest";
import { WebSocket } from "ws";
import { createHandlers } from "../src/handlers.js";
import { startServer } from "../src/server.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

export async function folder(files: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "mockvia-host-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

export const loginYaml = `id: login
method: POST
url: /login # ของทีม web
default: failed
responses:
  ok: { status: 200, body: { message: "hi {{body.user}}" } }
  failed: { status: 401 }
matchers:
  - id: right
    body: { fields: { user: ann } }
    response: ok
`;

export const shopFiles = {
  "mockvia.yaml": `name: shop
presets:
  down: { login: failed }
`,
  "routes/login.yaml": loginYaml,
  "routes/add.yaml": `id: add
method: POST
url: /cart
state: cart
default: added
responses:
  added: { status: 201, state: { add: "{{body}}" } }
`,
  "state/cart.json": '[{ "id": "a" }]',
};

export async function openHost() {
  const server = await startServer("secret", (send) =>
    createHandlers("9.9.9", send),
  );
  cleanups.push(server.close);
  const socket = new WebSocket(
    `ws://127.0.0.1:${server.port}`,
    subprotocolsOf("secret"),
  );
  const client = await EngineClient.connect(socket as unknown as EngineSocket);
  const events: EngineEvent[] = [];
  client.onEvent((event) => events.push(event));
  const ready = async (path: string) => {
    const project = await client.call("project.read", { path });
    if (project.state !== "ready") throw new Error(JSON.stringify(project));
    return project as ReadyProject;
  };
  return { server, client, events, ready };
}
