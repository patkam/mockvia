import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ForwardError, Forwarder, type HeaderPairs } from "../src/index.js";

interface Seen {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingMessage["headers"];
  body: string;
}

let api: Server;
let origin: string;
let seen: Seen;
let answer: { status: number; headers: [string, string][]; body?: string };
const forwarder = new Forwarder();

beforeEach(async () => {
  answer = { status: 200, headers: [] };
  api = createServer(async (request, response) => {
    const { method, url, headers } = request;
    seen = { method, url, headers, body: await text(request) };
    response.writeHead(answer.status, answer.headers.flat());
    response.end(answer.body);
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => api.once("listening", resolve));
  origin = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});

afterEach(() => {
  api.closeAllConnections();
  api.close();
});

const send = (
  url: string,
  {
    method = "GET",
    headers = [] as HeaderPairs,
    body = new Uint8Array() as Uint8Array | AsyncIterable<Uint8Array>,
    fresh = false,
  } = {},
  target = origin,
) => forwarder.send({ method, url, headers, body }, { target, fresh });

test("the path is added to the target as it was sent", async () => {
  await send("/a%2Fb/../c?x=1&x=%20", {}, `${origin}/v1/`);
  expect(seen).toMatchObject({
    method: "GET",
    url: "/v1/a%2Fb/../c?x=1&x=%20",
  });
  await send("http://elsewhere.test?q=1#top");
  expect(seen.url).toBe("/?q=1");
  await send("//elsewhere.test/x");
  expect(seen.url).toBe("//elsewhere.test/x");
});

test("headers of the connection stay behind and added ones win", async () => {
  await send("/", {
    headers: [
      ["Host", "localhost:4000"],
      ["Connection", "keep-alive, X-Hop"],
      ["X-Hop", "1"],
      ["If-None-Match", "x"],
      ["authorization", "old"],
      ["X-Kept", "yes"],
    ],
    fresh: true,
  });
  expect(seen.headers).toMatchObject({
    host: new URL(origin).host,
    "x-kept": "yes",
    authorization: "old",
  });
  expect(seen.headers).not.toHaveProperty("x-hop");
  expect(seen.headers).not.toHaveProperty("if-none-match");
  await forwarder.send(
    {
      method: "GET",
      url: "/",
      headers: [["authorization", "old"]],
      body: new Uint8Array(),
    },
    { target: origin, headers: { Authorization: "new" } },
  );
  expect(seen.headers.authorization).toBe("new");
});

test("bodies are sent whole or as a stream", async () => {
  await send("/", {
    method: "POST",
    headers: [["Content-Length", "99"]],
    body: Buffer.from("whole"),
  });
  expect(seen).toMatchObject({ method: "POST", body: "whole" });
  async function* parts() {
    yield Buffer.from("pa");
    yield Buffer.from("rts");
  }
  await send("/", { method: "PUT", body: parts() });
  expect(seen.body).toBe("parts");
});

test("redirects and cookies are made to work on the mock server", async () => {
  const locationOf = async (location: string, target = `${origin}/v1`) => {
    answer = { status: 302, headers: [["Location", location]] };
    return (await send("/", {}, target)).headers.find(
      ([name]) => name === "Location",
    )?.[1];
  };
  expect(await locationOf(`${origin}/v1/login?a=1`)).toBe("/login?a=1");
  expect(await locationOf("/v1")).toBe("/");
  expect(await locationOf("/v10/x")).toBe("/v10/x");
  expect(await locationOf("https://sso.test/x")).toBe("https://sso.test/x");
  expect(await locationOf("//sso.test/x")).toBe("//sso.test/x");
  expect(await locationOf(`${origin}/x`, origin)).toBe("/x");
  answer = {
    status: 200,
    headers: [
      ["Set-Cookie", "a=1; Domain=api.test; Path=/"],
      ["Set-Cookie", "b=2"],
    ],
  };
  const { headers } = await send("/");
  expect(headers.filter(([name]) => name === "Set-Cookie")).toEqual([
    ["Set-Cookie", "a=1; Path=/"],
    ["Set-Cookie", "b=2"],
  ]);
});

test("a target that cannot be reached says why", async () => {
  const failed = send("/", {}, "http://127.0.0.1:1");
  await expect(failed).rejects.toBeInstanceOf(ForwardError);
  await expect(failed).rejects.toMatchObject({ reason: "ECONNREFUSED" });
});
