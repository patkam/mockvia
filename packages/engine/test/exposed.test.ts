import { once } from "node:events";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, test } from "vitest";
import {
  isLoopback,
  type MockServerOptions,
  sameToken,
  startServer,
  urlOf,
} from "../src/index.js";
import { engineOf } from "./project.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

const secret = "a-token-for-the-mocks";
const mock = (id: string, method = "GET") =>
  `id: ${id}\nmethod: ${method}\nurl: /${id}\ndefault: ok\nresponses: { ok: { body: fine } }\n`;

async function serve(
  options: MockServerOptions,
  project: Parameters<typeof engineOf>[1] = {},
  mocks = [mock("a")],
) {
  const engine = engineOf(mocks, project);
  const server = await startServer(engine, 0, options);
  cleanups.push(server.close);
  return { engine, ...server };
}

const preflightOf = (origin: string) => ({
  method: "OPTIONS",
  headers: { origin, "access-control-request-method": "GET" },
});

async function send(
  url: string,
  { method = "GET", headers = {} }: { method?: string; headers?: object } = {},
) {
  const request = httpRequest(url, { method, headers: { ...headers } }).end();
  const [response] = await once(request, "response");
  response.resume();
  return response;
}

describe("the address", () => {
  it.each([
    ["localhost", true],
    ["127.0.0.1", true],
    ["127.1.2.3", true],
    ["::1", true],
    ["0.0.0.0", false],
    ["::", false],
    ["192.168.1.5", false],
    ["127.0.0.1.example.com", false],
  ])("%s is only for this computer: %s", (host, expected) => {
    expect(isLoopback(host)).toBe(expected);
  });

  it.each([
    ["0.0.0.0", "http://127.0.0.1:1"],
    ["::1", "http://[::1]:1"],
    ["mock.team", "http://mock.team:1"],
  ])("%s is reached at %s", (host, expected) => {
    expect(urlOf(host, 1)).toBe(expected);
  });

  it("opens on every address when asked", async () => {
    const { url, host } = await serve({ host: "0.0.0.0" });
    expect(host).toBe("0.0.0.0");
    expect(await (await fetch(`${url}/a`)).text()).toBe("fine");
  });

  it("explains an address that this computer does not have", async () => {
    await expect(serve({ host: "192.0.2.1" })).rejects.toMatchObject({
      code: "HOST_NOT_AVAILABLE",
      message: expect.stringContaining("0.0.0.0"),
    });
  });
});

describe("a mock server with a token", () => {
  it("answers only requests that carry it", async () => {
    const { url, engine } = await serve({ token: secret });
    const ask = (headers: Record<string, string>) =>
      fetch(`${url}/a`, { headers });
    for (const headers of [
      {},
      { "X-Mockvia-Token": "wrong" },
      { Authorization: `Bearer ${secret}` },
    ]) {
      const refused = await ask(headers as Record<string, string>);
      expect(refused.status).toBe(401);
      expect(await refused.json()).toMatchObject({
        error: { code: "UNAUTHORIZED" },
      });
    }
    expect(engine.log.entries).toEqual([]);
    expect((await ask({ "X-Mockvia-Token": secret })).status).toBe(200);
    expect(JSON.stringify(engine.log.toHar())).not.toContain(secret);
    expect(JSON.stringify(engine.log.entries)).not.toContain(secret);
  });

  it("lets a page ask first and read the refusal", async () => {
    const { url } = await serve({ token: secret });
    const origin = "http://page.example";
    const preflight = await send(`${url}/a`, preflightOf(origin));
    expect(preflight.statusCode).toBe(204);
    const refused = await send(`${url}/a`, { headers: { origin } });
    expect(refused.statusCode).toBe(401);
    expect(refused.headers["access-control-allow-origin"]).toBe(origin);
  });

  it("does not pass the token on to the real API", async () => {
    const received: string[] = [];
    const real = createServer((request, response) => {
      received.push(...request.rawHeaders);
      response.end("real");
    }).listen(0, "127.0.0.1");
    await once(real, "listening");
    cleanups.push(() => real.close());
    const { port } = real.address() as AddressInfo;
    const { url } = await serve(
      { token: secret },
      { proxy: { target: `http://127.0.0.1:${port}` } },
    );
    const reply = await fetch(`${url}/else`, {
      headers: { "X-Mockvia-Token": secret, "X-Kept": "yes" },
    });
    expect(await reply.text()).toBe("real");
    expect(received.join(" ").toLowerCase()).toContain("x-kept");
    expect(received).not.toContain(secret);
  });
});

test("tokens of any length are compared", () => {
  expect(sameToken("abc", "abc")).toBe(true);
  expect(sameToken("abc", "ab")).toBe(false);
  expect(sameToken("abc", undefined)).toBe(false);
});

describe("a list of origins", () => {
  const cors = ["https://app.example"];

  it("answers pages on the list", async () => {
    const { url } = await serve({}, { cors });
    const headers = { origin: "https://app.example" };
    const preflight = await send(`${url}/a`, preflightOf(headers.origin));
    expect(preflight.statusCode).toBe(204);
    const reply = await send(`${url}/a`, { headers });
    expect(reply.headers).toMatchObject({
      "access-control-allow-origin": headers.origin,
      "access-control-expose-headers": expect.stringContaining("X-Mockvia"),
    });
  });

  it("gives other pages no CORS headers", async () => {
    const { url } = await serve({}, { cors });
    const headers = { origin: "https://app.example.evil" };
    const replies = [
      await send(`${url}/a`, preflightOf(headers.origin)),
      await send(`${url}/a`, { headers }),
    ];
    expect(replies.map(({ statusCode }) => statusCode)).toEqual([404, 200]);
    for (const reply of replies) {
      const names = Object.keys(reply.headers).join(" ");
      expect(names).not.toContain("access-control");
    }
  });
});
