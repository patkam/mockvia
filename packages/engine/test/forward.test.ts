import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { gzipSync } from "node:zlib";
import { proposeMocks } from "@mockvia/proxy";
import type { ProjectFile } from "@mockvia/schema";
import { afterEach, expect, test, vi } from "vitest";
import { MockEngine, startServer } from "../src/index.js";
import { project } from "./project.js";

type Handle = (request: IncomingMessage, response: ServerResponse) => unknown;

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

async function startApi(handle: Handle) {
  const api = createServer(handle).listen(0, "127.0.0.1");
  await once(api, "listening");
  cleanups.push(() => {
    api.closeAllConnections();
    api.close();
  });
  return `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
}

async function serve(
  proxy: ProjectFile["proxy"],
  mocks: string[] = [],
  settings: Partial<ProjectFile> = {},
) {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-proxy-"));
  cleanups.push(() => rm(folder, { recursive: true, force: true }));
  const loaded = {
    ...project(mocks, { ...settings, ...(proxy && { proxy }) }),
    folder,
  };
  const engine = new MockEngine(loaded);
  const { url, close } = await startServer(engine, 0);
  cleanups.push(close);
  return { engine, url, folder, loaded };
}

const lastEntry = async (engine: MockEngine) => {
  await vi.waitFor(() =>
    expect(engine.log.entries.at(-1)?.durationMs).toBeDefined(),
  );
  return engine.log.entries.at(-1);
};

const search = `id: search
method: GET
url: /search
responses: { a: { body: { hit: mock } } }
matchers: [{ id: a, query: { name: a }, response: a }]
`;

const echo: Handle = async (request, response) => {
  const body = await text(request);
  response.setHeader("Content-Type", "application/json");
  response.setHeader("Access-Control-Allow-Origin", "https://only.test");
  response.setHeader("Vary", "Accept");
  response.setHeader("X-Real", "yes");
  response.end(
    JSON.stringify({
      url: request.url,
      auth: request.headers.authorization,
      body,
    }),
  );
};

test("only a request without a mock goes to the real API", async () => {
  const { engine, url } = await serve({ target: await startApi(echo) }, [
    search,
  ]);
  expect(await (await fetch(`${url}/search?name=a`)).json()).toEqual({
    hit: "mock",
  });
  expect((await fetch(`${url}/search?name=b`)).status).toBe(404);
  const real = await fetch(`${url}/orders?x=1`, {
    method: "POST",
    body: "sent",
    headers: { Origin: "http://localhost:3000" },
  });
  expect(await real.json()).toEqual({ url: "/orders?x=1", body: "sent" });
  expect(real.headers.get("x-mockvia-match")).toBe("proxy");
  expect(real.headers.get("access-control-allow-origin")).toBe(
    "http://localhost:3000",
  );
  expect(real.headers.get("access-control-expose-headers")).toContain("X-Real");
  expect(real.headers.get("vary")).toBe("Origin, Accept");
  expect(await lastEntry(engine)).toMatchObject({
    outcome: "proxy",
    status: 200,
    body: { text: "sent", size: 4 },
    responseBody: { text: expect.stringContaining("/orders?x=1") },
    closedByClient: false,
  });
  expect(engine.recorder.exchanges).toEqual([]);
});

test("headers come from .env and never reach the log", async () => {
  const { engine, url, folder } = await serve({
    target: await startApi(echo),
    headers: { Authorization: `Bearer \${API_TOKEN}` },
  });
  const failed = await fetch(`${url}/a`);
  expect(failed.status).toBe(502);
  expect(await failed.json()).toMatchObject({
    error: {
      code: "PROXY_FAILED",
      message: expect.stringContaining("API_TOKEN"),
    },
  });
  await writeFile(join(folder, ".env"), "API_TOKEN=very-secret");
  expect(await (await fetch(`${url}/a`)).json()).toMatchObject({
    auth: "Bearer very-secret",
  });
  expect((await lastEntry(engine))?.headers).not.toContainEqual(
    expect.objectContaining({ value: expect.stringContaining("very-secret") }),
  );
});

test("a real API that cannot answer is a 502 that explains itself", async () => {
  const { engine, url, loaded } = await serve({ target: "http://127.0.0.1:1" });
  const response = await fetch(`${url}/a`);
  expect(response.status).toBe(502);
  expect(await response.text()).toContain("ECONNREFUSED");
  expect(await lastEntry(engine)).toMatchObject({
    outcome: "proxy",
    status: 502,
    warnings: [expect.stringContaining("http://127.0.0.1:1")],
  });
  engine.load({
    ...loaded,
    project: {
      name: "x",
      proxy: { target: url.replace("127.0.0.1", "localhost") },
    },
  });
  expect(await (await fetch(`${url}/a`)).text()).toContain("ตัวนี้เอง");
});

test("large bodies pass through in both directions", async () => {
  const size = 5 * 1024 * 1024;
  const { engine, url } = await serve(
    {
      target: await startApi(async (request, response) => {
        const body = await text(request);
        response.end(body + body);
      }),
    },
    [],
    { matchBodyBytes: 1000, cors: false },
  );
  engine.recorder.start();
  const response = await fetch(`${url}/a`, {
    method: "PUT",
    body: "x".repeat(size),
  });
  expect((await response.text()).length).toBe(size * 2);
  expect(await lastEntry(engine)).toMatchObject({
    body: { size, truncated: true },
    responseBody: { size: size * 2, truncated: true },
  });
  expect(engine.recorder.skipped).toMatchObject([{ reason: "too-large" }]);
});

test("a streamed answer arrives as it is sent", async () => {
  let finish = () => {};
  const { url } = await serve({
    target: await startApi((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write("data: 1\n\n");
      finish = () => response.end("data: 2\n\n");
    }),
  });
  const response = await fetch(`${url}/events`);
  const reader = response.body?.getReader();
  const read = async () =>
    new TextDecoder().decode((await reader?.read())?.value);
  expect(await read()).toBe("data: 1\n\n");
  finish();
  expect(await read()).toBe("data: 2\n\n");
});

test("answers without a body keep their headers", async () => {
  const { engine, url } = await serve({
    target: await startApi((request, response) => {
      response.statusCode = request.url === "/none" ? 204 : 200;
      if (request.method === "HEAD") response.setHeader("Content-Length", "7");
      response.end();
    }),
  });
  const head = await fetch(`${url}/a`, { method: "HEAD" });
  expect(head.headers.get("content-length")).toBe("7");
  expect((await fetch(`${url}/none`)).status).toBe(204);
  expect(await lastEntry(engine)).toMatchObject({ closedByClient: false });
});

test("a cut connection is told apart from a client that left", async () => {
  let arrived = () => {};
  const waiting = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const left = vi.fn();
  const { engine, url } = await serve({
    target: await startApi((request, response) => {
      if (request.url === "/cut") {
        response.writeHead(200, { "Content-Length": "100" });
        response.write("part", () => response.destroy());
        return;
      }
      request.once("close", left);
      response.once("close", left);
      arrived();
      if (request.url === "/slow") response.write("part");
    }),
  });
  engine.recorder.start();
  await expect(
    fetch(`${url}/cut`).then((response) => response.text()),
  ).rejects.toThrow();
  expect(await lastEntry(engine)).toMatchObject({
    closedByClient: false,
    warnings: [expect.stringContaining("ตัดการเชื่อมต่อ")],
  });
  for (const path of ["/silent", "/slow"]) {
    const request = httpRequest(`${url}${path}`).on("error", () => {});
    request.end();
    if (path === "/slow") await once(request, "response");
    else await waiting;
    request.destroy();
    await vi.waitFor(() =>
      expect(engine.log.entries.at(-1)).toMatchObject({
        url: path,
        closedByClient: true,
      }),
    );
  }
  await vi.waitFor(() => expect(left).toHaveBeenCalled());
  expect(engine.recorder.exchanges).toEqual([]);
});

test("while recording, a request that no matcher fits is forwarded too", async () => {
  const { engine, url, loaded } = await serve(
    { target: await startApi(echo), record: ["/search", "/api/*"] },
    [search],
  );
  engine.recorder.start();
  const real = await fetch(`${url}/search?name=b`, {
    headers: { "If-None-Match": "x" },
  });
  expect(real.headers.get("x-mockvia-match")).toBe("search; proxy");
  expect(
    (await fetch(`${url}/search?name=a`)).headers.get("x-real"),
  ).toBeNull();
  await fetch(`${url}/api/v1/users`);
  await fetch(`${url}/other`);
  await vi.waitFor(() =>
    expect(engine.recorder.exchanges).toMatchObject([
      { path: "/search", mock: "search" },
      { path: "/api/v1/users", mock: undefined },
    ]),
  );
  engine.load({ ...loaded, project: { name: "x" } });
  expect(engine.recorder.recording).toBe(false);
  expect((await fetch(`${url}/other`)).status).toBe(404);
});

test("recorded mocks answer like the real API did", async () => {
  const people = { a: { id: 1, name: "สมชาย" }, b: { id: 2, name: "b" } };
  const target = await startApi(async (request, response) => {
    const { searchParams, pathname } = new URL(`${target}${request.url}`);
    response.setHeader("Set-Cookie", "sid=secret");
    response.setHeader("X-Page", "1");
    if (pathname === "/v1/page") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.setHeader("Content-Encoding", "gzip");
      response.end(gzipSync("<p>{{ สวัสดี }}</p>"));
      return;
    }
    const name =
      request.method === "POST"
        ? JSON.parse(await text(request)).name
        : searchParams.get("name");
    const found = people[name as "a"];
    response.setHeader("Content-Type", "application/json");
    response.statusCode = found ? 200 : 404;
    response.end(JSON.stringify(found ?? { message: "not found" }));
  });
  const { engine, url, loaded } = await serve({ target: `${target}/v1` });
  engine.recorder.start();
  const post = (name: string) =>
    ["/people", { method: "POST", body: JSON.stringify({ name }) }] as const;
  const requests: (readonly [string, RequestInit?])[] = [
    ["/people?name=a"],
    ["/people?name=b"],
    ["/people"],
    post("a"),
    post("zzz"),
    ["/page"],
  ];
  const ask = async () => {
    const answers = [];
    for (const [path, init] of requests) {
      const response = await fetch(`${url}${path}`, {
        ...init,
        headers: { "Content-Type": "application/json" },
      });
      answers.push({
        status: response.status,
        page: response.headers.get("x-page"),
        body: await response.text(),
      });
    }
    return answers;
  };
  const real = await ask();
  await vi.waitFor(() =>
    expect(engine.recorder.exchanges).toHaveLength(requests.length),
  );
  const { mocks } = proposeMocks(engine.recorder.exchanges, [], {
    merge: [],
    keepSecrets: [],
  });
  expect(JSON.stringify(mocks)).not.toContain("sid=");
  engine.load({
    ...loaded,
    project: { name: "x" },
    mocks: mocks.map(({ mock }) => mock),
  });
  expect(await ask()).toEqual(real);
  expect(engine.log.entries.at(-1)?.outcome).toBe("default");
});

test("a forwarded request keeps its session alive but does not carry it", async () => {
  const seen: IncomingMessage["headers"][] = [];
  const target = await startApi((request, response) => {
    seen.push(request.headers);
    response.end();
  });
  const { engine, url } = await serve({ target });
  await fetch(`${url}/real`, {
    headers: { "X-Mockvia-Session": "a", Cookie: "mockvia_session=a; sid=1" },
  });
  expect(seen[0]?.["x-mockvia-session"]).toBeUndefined();
  expect(seen[0]?.cookie).toBe("sid=1");
  expect(engine.sessions.list().map(({ name }) => name)).toEqual(["a"]);
  expect(await lastEntry(engine)).toMatchObject({
    outcome: "proxy",
    session: "a",
  });
});
