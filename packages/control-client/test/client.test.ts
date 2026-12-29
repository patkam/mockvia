import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import {
  ControlClient,
  ControlError,
  defaultControlUrl,
} from "../src/index.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0)) await undo();
});

async function answering(status: number, text: string) {
  const asked: string[] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    asked.push(`${request.method} ${request.url} ${body}`.trim());
    response.statusCode = status;
    response.end(status === 204 ? undefined : text);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { asked, client: new ControlClient(`http://127.0.0.1:${port}/`) };
}

test("sends each call to its endpoint", async () => {
  const { asked, client } = await answering(200, "{}");
  await client.health();
  await client.routes();
  await client.setOverride("a b", "ok");
  await client.clearOverride("a");
  await client.applyPreset("ล่ม");
  await client.reset();
  await client.log();
  await client.log({ after: 3, before: 9, route: "a" });
  await client.connections();
  await client.sendToSocket("a b", { response: "ok" });
  await client.match({ method: "GET", url: "/a" });
  await client.startCoverage();
  await client.coverage();
  await client.readState("cart");
  await client.writeState("cart", [{ id: 1 }]);
  await client.checkDrift({ against: "live" });
  await client.drift();
  expect(asked).toEqual([
    "GET /__mockvia/health",
    "GET /__mockvia/routes",
    'PUT /__mockvia/routes/a%20b/override {"response":"ok"}',
    "DELETE /__mockvia/routes/a/override",
    'PUT /__mockvia/preset {"name":"ล่ม"}',
    "POST /__mockvia/reset",
    "GET /__mockvia/log",
    "GET /__mockvia/log?after=3&before=9&route=a",
    "GET /__mockvia/ws",
    'POST /__mockvia/ws/a%20b/send {"response":"ok"}',
    'POST /__mockvia/match {"method":"GET","url":"/a"}',
    "POST /__mockvia/coverage/start",
    "GET /__mockvia/coverage",
    "GET /__mockvia/state/cart",
    'PUT /__mockvia/state/cart {"items":[{"id":1}]}',
    'POST /__mockvia/drift {"against":"live"}',
    "GET /__mockvia/drift",
  ]);
});

test("a client of one session names it in every call", async () => {
  const { asked, client } = await answering(200, "{}");
  const own = client.withSession("test 1&2");
  await own.reset();
  await own.log({ after: 3 });
  await client.reset();
  await client.sessions();
  await client.endSession("a/b");
  expect(own.url).toBe(client.url);
  expect(asked).toEqual([
    "POST /__mockvia/reset?session=test+1%262",
    "GET /__mockvia/log?after=3&session=test+1%262",
    "POST /__mockvia/reset",
    "GET /__mockvia/sessions",
    "DELETE /__mockvia/sessions/a%2Fb",
  ]);
});

test("answers nothing for calls that return nothing", async () => {
  const { asked, client } = await answering(204, "");
  expect(await client.clearLog()).toBeUndefined();
  expect(await client.resetState()).toBeUndefined();
  await client.resetState("cart");
  expect(asked.at(-1)).toBe('POST /__mockvia/state/reset {"name":"cart"}');
});

test("throws the code and message that Mockvia answered", async () => {
  const error = { code: "PRESET_NOT_FOUND", message: "ไม่มี preset" };
  const { client } = await answering(404, JSON.stringify({ error }));
  const failure = await client.applyPreset("x").catch((thrown) => thrown);
  expect(failure).toBeInstanceOf(ControlError);
  expect(failure).toMatchObject({ ...error, status: 404, problems: [] });
});

test.each([
  [200, "<html>"],
  [404, '{"message":"no"}'],
  [500, "null"],
])("says when %i %s is not from Mockvia", async (status, text) => {
  const { client } = await answering(status, text);
  await expect(client.health()).rejects.toMatchObject({
    code: "UNEXPECTED_ANSWER",
    status,
  });
});

test("says how to start Mockvia when nothing listens", async () => {
  const client = new ControlClient("http://127.0.0.1:1");
  await expect(client.health()).rejects.toMatchObject({
    code: "UNREACHABLE",
    message: expect.stringContaining("mockvia serve"),
  });
  expect(new ControlClient().url).toBe(defaultControlUrl);
});

test("sends the token with every call, also of a session", async () => {
  const seen: (string | undefined)[] = [];
  const server = createServer(({ headers }, response) => {
    seen.push(headers.authorization);
    response.end("{}");
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => server.close());
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  const client = new ControlClient(url, undefined, "secret");
  await client.reload();
  await client.withSession("a").reset();
  await new ControlClient(url).health();
  expect(seen).toEqual(["Bearer secret", "Bearer secret", undefined]);
  expect(JSON.stringify(client)).not.toContain("secret");
});
