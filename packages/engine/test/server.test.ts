import { once } from "node:events";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, expect, test } from "vitest";
import {
  EngineError,
  type LogEvent,
  type MockServer,
  startServer,
} from "../src/index.js";
import { engineOf } from "./project.js";

const servers: MockServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serve(...args: Parameters<typeof engineOf>) {
  const engine = engineOf(...args);
  const server = await startServer(engine, 0);
  servers.push(server);
  return { engine, ...server };
}

const mock = (id: string, response: string, method = "GET") =>
  `id: ${id}\nmethod: ${method}\nurl: /${id}\ndefault: ok\nresponses: { ok: ${response}, other: { body: other } }\n`;

interface RawReply {
  status: number | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}

async function send(
  url: string,
  method: string,
  headers: Record<string, string> = {},
  body = "",
): Promise<RawReply> {
  const request = httpRequest(url, { method, headers });
  request.end(body);
  const [response] = await once(request, "response");
  let text = "";
  for await (const chunk of response) text += chunk;
  return { status: response.statusCode, headers: response.headers, body: text };
}

test("answers over HTTP on 127.0.0.1 with the match header", async () => {
  const { url } = await serve([
    mock(
      "hello",
      "{ status: 201, body: { hi: สวัสดี }, headers: { X-A: [a, b] } }",
    ),
  ]);
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  const response = await fetch(`${url}/hello`);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ hi: "สวัสดี" });
  expect(response.headers.get("x-a")).toBe("a, b");
  expect(response.headers.get("content-type")).toBe(
    "application/json; charset=utf-8",
  );
  expect(response.headers.get("x-mockvia-match")).toBe(
    "hello; default; response=ok",
  );
});

test("a request without a mock is a 404 that explains itself", async () => {
  const { url } = await serve([]);
  const response = await fetch(`${url}/nope?a=1`);
  expect(response.status).toBe(404);
  expect(response.headers.get("x-mockvia-match")).toBe("none");
  expect(await response.json()).toEqual({
    error: {
      code: "MOCK_NOT_FOUND",
      message:
        "Mockvia ไม่มี mock ของ GET /nope ให้สร้าง mock นี้หรือตรวจ method กับ URL",
      method: "GET",
      path: "/nope",
    },
  });
});

test("the match header can be turned off", async () => {
  const { url } = await serve([mock("a", "{}")], { matchHeader: false });
  const response = await fetch(`${url}/a`, { headers: { origin: "http://x" } });
  expect(response.headers.has("x-mockvia-match")).toBe(false);
});

test.each(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])(
  "%s reaches a mock of that method and one of ANY",
  async (method) => {
    const { url } = await serve([
      mock("exact", "{ status: 202, body: x }", method),
      mock("any", "{ status: 203, body: x }", "ANY"),
    ]);
    const exact = await send(`${url}/exact`, method);
    expect(exact.status).toBe(202);
    expect(exact.body).toBe(method === "HEAD" ? "" : "x");
    expect((await send(`${url}/any`, method)).status).toBe(203);
  },
);

test.each(["/%zz", "/a//b", `/${"x".repeat(3000)}`, "/__proto__"])(
  "odd path %s still gets Mockvia's 404",
  async (path) => {
    const { url } = await serve([]);
    const { status, headers } = await send(url + path, "GET");
    expect([status, headers["x-mockvia-match"]]).toEqual([404, "none"]);
  },
);

test.each(["application/json", "nonsense", "multipart/form-data"])(
  "a body of the type %s that cannot be parsed is not refused",
  async (type) => {
    const { url, engine } = await serve([mock("a", "{}", "ANY")]);
    for (const method of ["POST", "GET"]) {
      const { status } = await send(
        `${url}/a`,
        method,
        { "content-type": type, "content-length": "5" },
        "{oops",
      );
      expect(status).toBe(200);
      expect(engine.log.entries.at(-1)?.body.text).toBe("{oops");
    }
  },
);

test("a body larger than the limit is still answered", async () => {
  const { url, engine } = await serve(
    [mock("a", '{ body: "{{body}}" }', "POST")],
    {
      matchBodyBytes: 100,
    },
  );
  const body = "x".repeat(3_000_000);
  expect(await (await fetch(`${url}/a`, { method: "POST", body })).text()).toBe(
    "",
  );
  const [entry] = engine.log.entries;
  expect(entry?.body).toMatchObject({ size: 3_000_000, truncated: true });
  expect(entry?.warnings).toEqual(["template {{body}} ไม่มีค่า"]);
});

test("a page on another origin can post JSON with a cookie", async () => {
  const { url, engine } = await serve([mock("login", "{ body: ok }", "POST")]);
  const origin = "http://localhost:5173";
  const preflight = await send(`${url}/login`, "OPTIONS", {
    origin,
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type,x-user",
  });
  expect(preflight.status).toBe(204);
  expect(preflight.headers).toMatchObject({
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "content-type,x-user",
    "access-control-allow-methods": expect.stringContaining("POST"),
    "x-mockvia-match": "cors-preflight",
  });
  const response = await send(
    `${url}/login`,
    "POST",
    { origin, cookie: "a=1", "content-type": "application/json" },
    "{}",
  );
  expect(response.headers).toMatchObject({
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-expose-headers": "Content-Type, X-Mockvia-Match",
    vary: "Origin",
  });
  expect(engine.log.entries.map(({ outcome }) => outcome)).toEqual([
    "cors-preflight",
    "default",
  ]);
});

test("headers of the response win over automatic CORS", async () => {
  const { url } = await serve([
    mock(
      "a",
      '{ headers: { Access-Control-Allow-Origin: "https://only.example", access-control-expose-headers: X-B } }',
    ),
  ]);
  const { headers } = await send(`${url}/a`, "GET", { origin: "http://x" });
  expect(headers["access-control-allow-origin"]).toBe("https://only.example");
  expect(headers["access-control-expose-headers"]).toBe("X-B");
});

test("CORS can be turned off, and an OPTIONS mock answers its own preflight", async () => {
  const preflight = {
    origin: "http://x",
    "access-control-request-method": "POST",
  };
  const off = await serve([mock("a", "{}")], { cors: false });
  const response = await send(`${off.url}/a`, "OPTIONS", preflight);
  expect(response.status).toBe(404);
  expect(response.headers).not.toHaveProperty("access-control-allow-origin");
  const own = await serve([mock("a", "{ status: 418 }", "OPTIONS")]);
  expect((await send(`${own.url}/a`, "OPTIONS", preflight)).status).toBe(418);
});

test("a delayed response keeps the response chosen at the start", async () => {
  const { url, engine } = await serve([
    mock("slow", "{ body: slow, delayMs: 300 }"),
  ]);
  const started = performance.now();
  const pending = fetch(`${url}/slow`).then((response) => response.text());
  while (engine.log.entries.length === 0) await sleep(5);
  engine.shared.setOverride("slow", "other");
  expect(await (await fetch(`${url}/slow`)).text()).toBe("other");
  expect(await pending).toBe("slow");
  const took = performance.now() - started;
  expect(took).toBeGreaterThanOrEqual(295);
  expect(took).toBeLessThan(600);
});

test("reset and timeout cut the connection, empty has no body", async () => {
  const { url, engine } = await serve(
    [
      mock("reset", "{ fault: reset }"),
      mock("timeout", "{ fault: timeout }"),
      mock("empty", "{ fault: empty, status: 502, body: x }"),
    ],
    { timeoutMs: 150 },
  );
  await expect(fetch(`${url}/reset`)).rejects.toThrow("fetch failed");
  const started = performance.now();
  await expect(fetch(`${url}/timeout`)).rejects.toThrow("fetch failed");
  expect(performance.now() - started).toBeGreaterThanOrEqual(145);
  const { status, headers, body } = await send(`${url}/empty`, "GET");
  expect([status, headers.connection, body]).toEqual([502, "close", ""]);
  expect(headers).not.toHaveProperty("content-type");
  expect(engine.log.entries.map((entry) => entry.status)).toEqual([
    null,
    null,
    502,
  ]);
});

test("a client that leaves early is logged and does not stop the server", async () => {
  const { url, engine } = await serve([
    mock("slow", "{ delayMs: 60000 }"),
    mock("stuck", "{ fault: timeout }"),
    mock("ok", "{ body: fine }"),
  ]);
  for (const path of ["/slow", "/stuck"]) {
    const stop = new AbortController();
    const pending = fetch(url + path, { signal: stop.signal });
    const events: LogEvent[] = [];
    const unsubscribe = engine.log.subscribe((event) => {
      events.push(event);
      if (event.type === "added") stop.abort();
    });
    await expect(pending).rejects.toThrow();
    while (events.length < 2) await sleep(5);
    unsubscribe();
    expect(events[1]).toMatchObject({
      type: "updated",
      entry: { closedByClient: true },
    });
  }
  expect(await (await fetch(`${url}/ok`)).text()).toBe("fine");
});

test("a client that leaves in the middle of its body is ignored", async () => {
  const { url, port, engine } = await serve([
    mock("a", "{ body: fine }", "ANY"),
  ]);
  const socket = connect(port, "127.0.0.1");
  await once(socket, "connect");
  socket.write(
    "POST /a HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\nhalf",
  );
  await sleep(50);
  socket.destroy();
  await sleep(50);
  expect(await (await fetch(`${url}/a`)).text()).toBe("fine");
  expect(engine.log.entries).toHaveLength(1);
});

test("a port in use names the port and the fix", async () => {
  const { port } = await serve([]);
  const error = await startServer(engineOf([], { port })).catch(
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(EngineError);
  expect(error).toMatchObject({
    code: "PORT_IN_USE",
    message: `port ${port} ถูกโปรแกรมอื่นใช้อยู่ ให้ปิดโปรแกรมนั้นหรือเปลี่ยน port ใน mockvia.yaml`,
  });
});

test("two projects run side by side", async () => {
  const [one, two] = await Promise.all([
    serve([mock("a", "{ body: one }")]),
    serve([mock("a", "{ body: two }")]),
  ]);
  const texts = [one, two].map(async ({ url }) =>
    (await fetch(`${url}/a`)).text(),
  );
  expect(await Promise.all(texts)).toEqual(["one", "two"]);
});

test("requests at the same time neither lose nor repeat an item", async () => {
  const { url, engine } = await serve(
    [
      `id: add
method: POST
url: /cart
state: cart
default: added
responses:
  added: { status: 201, delayMs: 5, state: { add: "{{body}}" }, body: "{{state.cart.count}}" }
`,
    ],
    {},
    [{}],
  );
  const counts = await Promise.all(
    Array.from({ length: 100 }, async (_, id) => {
      const body = JSON.stringify({ id });
      const response = await fetch(`${url}/cart`, { method: "POST", body });
      return Number(await response.text());
    }),
  );
  expect(counts.toSorted((a, b) => a - b)).toEqual(
    Array.from({ length: 100 }, (_, index) => index + 1),
  );
  expect(engine.shared.readState("cart")).toHaveLength(100);
});

test("50 matchers add less than 10 ms to a request", async () => {
  const matchers = Array.from(
    { length: 50 },
    (_, index) =>
      `  - { id: m${index}, query: { a: { regex: "x+${index}" } }, body: { fields: { "user.name": { regex: ".*y${index}" } } }, response: ok }`,
  ).join("\n");
  const { url } = await serve([
    `id: many\nmethod: POST\nurl: /many\nresponses: { ok: { body: hit } }\nmatchers:\n${matchers}\n`,
  ]);
  const ask = async () => {
    const response = await fetch(`${url}/many?a=xx49`, {
      method: "POST",
      body: JSON.stringify({ user: { name: "xy49" } }),
    });
    return response.text();
  };
  for (let round = 0; round < 50; round += 1) await ask();
  const times: number[] = [];
  for (let round = 0; round < 100; round += 1) {
    const started = performance.now();
    expect(await ask()).toBe("hit");
    times.push(performance.now() - started);
  }
  const median = times.toSorted((a, b) => a - b)[50];
  expect(median).toBeLessThan(10);
});
