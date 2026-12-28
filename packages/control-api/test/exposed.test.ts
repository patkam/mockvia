import { once } from "node:events";
import { request } from "node:http";
import { EngineError } from "@mockvia/engine";
import { describe, expect, it } from "vitest";
import { checkExposure } from "../src/index.js";
import { openControl } from "./open-api.js";

const token = "a-token-for-the-team";
const bearer = { Authorization: `Bearer ${token}` };

async function healthAs(url: string, headers: Record<string, string>) {
  const asked = request(`${url}/__mockvia/health`, { headers }).end();
  const [reply] = await once(asked, "response");
  let text = "";
  for await (const chunk of reply) text += chunk;
  return { status: reply.statusCode, health: JSON.parse(text) };
}

describe("a control API with a token", () => {
  it.each(["0.0.0.0", "127.0.0.1"])(
    "on %s refuses without it",
    async (host) => {
      const { ask, server } = await openControl({}, { host, token });
      for (const headers of [
        {},
        { Authorization: "Bearer wrong" },
        { Authorization: token },
        { Authorization: `Basic ${token}` },
      ] as Record<string, string>[]) {
        const reply = await ask("reset", { method: "POST", headers });
        expect(reply.status).toBe(401);
        expect(reply.headers.get("www-authenticate")).toBe("Bearer");
        expect((await reply.json()).error.code).toBe("UNAUTHORIZED");
      }
      expect((await ask("health")).status).toBe(401);
      expect((await ask("none")).status).toBe(401);
      expect(server.engine.shared.overrides).toEqual({});
    },
  );

  it("does everything for a client that has it", async () => {
    const { client, server } = await openControl(
      {},
      { host: "0.0.0.0", token },
    );
    await client.setOverride("login", "down");
    await client.withSession("a").setOverride("login", "ok");
    expect(server.engine.shared.overrides).toEqual({ login: "down" });
    expect((await client.sessions()).sessions).toHaveLength(1);
  });

  it("answers under the name of the computer, but never a web page", async () => {
    const { control } = await openControl({}, { host: "0.0.0.0", token });
    const named = { ...bearer, Host: "mock.team:4100" };
    expect((await healthAs(control.url, named)).status).toBe(200);
    const page = { ...named, Origin: "http://mock.team" };
    expect((await healthAs(control.url, page)).status).toBe(403);
  });
});

describe("the URL of the mocks in health", () => {
  const named = { ...bearer, Host: "mock.team:4100" };
  const options = { host: "0.0.0.0", token };

  it("has the name that the caller used when every address is open", async () => {
    const mockServer = { host: "0.0.0.0", port: 4000, url: "http://x" };
    const { control } = await openControl({}, options, { mockServer });
    const { health } = await healthAs(control.url, named);
    expect(health.url).toBe("http://mock.team:4000");
  });

  it("is the public one when it is set", async () => {
    const publicUrl = "https://mock.example";
    const { control } = await openControl({}, options, { publicUrl });
    const { health } = await healthAs(control.url, named);
    expect(health.url).toBe(publicUrl);
  });
});

it.each([undefined, "127.0.0.1", "localhost"])(
  "host %s needs no token",
  (host) => expect(() => checkExposure({ host })).not.toThrow(),
);

it("does not open to others without a token, and says how to set one", async () => {
  const opening = openControl({}, { host: "0.0.0.0" });
  await expect(opening).rejects.toMatchObject({
    code: "TOKEN_REQUIRED",
    message: expect.stringMatching(/MOCKVIA_TOKEN.*--token/),
  });
});

describe("a control API that only reads", () => {
  it("refuses every change", async () => {
    const { ask, server, heard } = await openControl({}, { readOnly: true });
    for (const [method, path, body] of [
      ["PUT", "routes/login/override", { response: "down" }],
      ["PUT", "routes/login/override?session=a", { response: "down" }],
      ["DELETE", "routes/login/override"],
      ["PUT", "preset", { name: "ระบบล่ม" }],
      ["POST", "reset"],
      ["DELETE", "log"],
      ["POST", "coverage/start"],
      ["PUT", "state/cart", { items: [] }],
      ["POST", "state/reset"],
      ["DELETE", "sessions/a"],
      ["POST", "drift"],
    ] as const) {
      const reply = await ask(path, {
        method,
        ...(body && { body: JSON.stringify(body) }),
      });
      expect([path, reply.status]).toEqual([path, 403]);
      expect((await reply.json()).error.code).toBe("READ_ONLY");
    }
    expect(heard).toEqual([]);
    expect(server.engine.sessions.list()).toEqual([]);
  });

  it("still reads, matches and reloads", async () => {
    const { client, ask } = await openControl({}, { readOnly: true });
    expect((await client.health()).readOnly).toBe(true);
    expect((await ask("health", { method: "HEAD" })).status).toBe(200);
    const sample = { method: "POST", url: "/login" };
    expect((await client.match(sample)).response).toBe("failed");
    expect(await client.reload()).toEqual({
      mocks: 2,
      commit: null,
      warnings: [],
    });
  });
});

describe("reload", () => {
  it("names the commit when the project came from git", async () => {
    const reload = async () => ({ warnings: [], commit: "abc" });
    const { client } = await openControl({}, {}, { reload });
    expect((await client.reload()).commit).toBe("abc");
  });

  it("says when git cannot be reached", async () => {
    const reload = async () => {
      throw new EngineError("SOURCE_UNAVAILABLE", "no network");
    };
    const { client } = await openControl({}, {}, { reload });
    await expect(client.reload()).rejects.toMatchObject({
      code: "SOURCE_UNAVAILABLE",
      status: 502,
    });
  });
});

it("the log has another id after it is cleared", async () => {
  const { client, send } = await openControl();
  const { logId } = await client.log();
  await send("/login", {});
  expect((await client.log()).logId).toBe(logId);
  await client.clearLog();
  expect((await client.log()).logId).not.toBe(logId);
});
