import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { MockFile } from "@mockvia/schema";
import { loadProject } from "@mockvia/schema/project-folder";
import { afterEach } from "vitest";
import {
  type Against,
  checkProject,
  type FixOptions,
  proposeFix,
} from "../src/index.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

export interface Asked {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingMessage["headers"];
  body: string;
}

type Answer = (asked: Asked) => {
  status?: number;
  body?: unknown;
  type?: string;
};

export async function startApi(answer: Answer) {
  const asked: Asked[] = [];
  const server = createServer(async (request, response) => {
    const chunks = await Array.fromAsync(request);
    const { method, url, headers } = request;
    const one = {
      method,
      url,
      headers,
      body: Buffer.concat(chunks).toString(),
    };
    asked.push(one);
    const { status = 200, body, type = "application/json" } = answer(one);
    response.writeHead(status, { "Content-Type": type });
    response.end(typeof body === "string" ? body : JSON.stringify(body));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { target: `http://127.0.0.1:${port}`, asked };
}

export async function openProject(
  mocks: readonly (Partial<MockFile> & { id: string })[],
  project: object = {},
  files: Record<string, unknown> = {},
) {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-drift-"));
  cleanups.push(() => rm(folder, { recursive: true, force: true }));
  const write = async (name: string, content: unknown) => {
    await mkdir(dirname(join(folder, name)), { recursive: true });
    const text =
      typeof content === "string" ? content : JSON.stringify(content);
    await writeFile(join(folder, name), text);
  };
  const writeMock = (mock: Partial<MockFile> & { id: string }) =>
    write(`routes/${mock.id}.yaml`, { method: "GET", ...mock });
  await write("mockvia.yaml", { name: "shop", ...project });
  for (const mock of mocks) await writeMock(mock);
  for (const [name, content] of Object.entries(files)) {
    await write(name, content);
  }
  const load = () => loadProject(folder);
  const check = async (against: Against, mock?: string) => {
    const drifts = await checkProject(await load(), { against, mock });
    return Object.fromEntries(
      drifts.map(({ mock: id, response, check: { checkedAt: _, ...rest } }) => [
        `${id}/${response}`,
        rest,
      ]),
    );
  };
  const propose = async (options: Partial<FixOptions> & { mock: string }) =>
    proposeFix(await load(), {
      response: "ok",
      against: "openapi",
      way: "fill",
      keepSecrets: false,
      ...options,
    });
  const read = (name: string) => readFile(join(folder, name), "utf8");
  return { folder, write, writeMock, load, check, propose, read };
}

export const userSchema = {
  type: "object",
  required: ["id", "name"],
  properties: {
    id: { type: "integer" },
    name: { type: "string", example: "Ann" },
    age: { type: "integer", example: 20 },
  },
};

export const apiWith = (schema: unknown, paths: object = {}) => ({
  openapi: "3.0.3",
  info: { title: "Shop", version: "1" },
  servers: [{ url: "/v1" }],
  paths: {
    "/users/{id}": {
      get: {
        responses: {
          200: {
            description: "OK",
            content: { "application/json": { schema } },
          },
          404: { description: "None" },
          "5XX": { content: { "text/html": {} } },
          204: { description: "Nothing" },
        },
      },
    },
    ...paths,
  },
});

export const userMock = (body: unknown, more: object = {}) => ({
  id: "user",
  url: "/users/:id",
  default: "ok",
  responses: { ok: { status: 200, body } } as MockFile["responses"],
  ...more,
});
