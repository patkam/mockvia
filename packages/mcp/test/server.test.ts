import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { ControlClient } from "@mockvia/control-client";
import { expect, it } from "vitest";
import { serveMcp } from "../src/index.js";
import { fileIn, openMcp, serve, shopCopy } from "./open-mcp.js";

it("forces responses until they are reset", async () => {
  const folder = await shopCopy();
  const { url, control } = await serve(folder);
  const { call, read } = await openMcp(folder, { control });
  const status = async (session?: string) =>
    (
      await fetch(`${url}/cart`, {
        headers: session === undefined ? {} : { "X-Mockvia-Session": session },
      })
    ).status;
  await call("set_override", { mock: "get-cart", response: "error-500" });
  expect(await status()).toBe(500);
  const { mocks, mockServer } = await read("list_mocks");
  expect(mockServer).toBe(url);
  expect(mocks[0]).toMatchObject({ id: "get-cart", override: "error-500" });
  await call("set_override", { mock: "get-cart", response: null });
  expect(await status()).toBe(200);
  await call("apply_preset", { name: "ระบบล่ม", session: "one" });
  expect([await status("one"), await status()]).toEqual([500, 200]);
  await call("reset_overrides", { session: "one" });
  expect(await status("one")).toBe(200);
  expect(await call("reset_state")).toContain("ทุก store");
  expect(await call("reset_state", { store: "cart" })).toContain("cart");
});

it("has only reading tools when it is read-only", async () => {
  const folder = await shopCopy();
  const writable = await openMcp(folder);
  const { client, call, refusal } = await openMcp(folder, { isReadOnly: true });
  const { tools } = await client.listTools();
  expect(tools.map(({ name }) => name).toSorted()).toEqual([
    "get_coverage",
    "get_mock",
    "list_mocks",
    "match_request",
    "read_drift",
    "read_log",
    "read_state",
  ]);
  expect(tools.every(({ annotations }) => annotations?.readOnlyHint)).toBe(
    true,
  );
  await call("list_mocks");
  const all = (await writable.client.listTools()).tools;
  for (const { name } of all.slice(tools.length)) {
    expect(await refusal(name)).toContain("อ่านอย่างเดียว");
  }
  expect(await refusal("nothing")).toContain('ไม่มี tool "nothing"');
});

it("does not touch the mock server of another project", async () => {
  const folder = await shopCopy();
  const { control } = await serve(await shopCopy());
  const { call, read, refusal } = await openMcp(folder, { control });
  const wrong = { mock: "get-cart", response: "error-500" };
  expect(await refusal("set_override", wrong)).toContain("project อื่น");
  expect(
    (await read("match_request", { method: "GET", url: "/cart" })).checkedWith,
  ).toContain("ไฟล์");
  expect(
    await call("connect_wire", {
      mock: "get-cart",
      matcher: null,
      response: "slow",
    }),
  ).toContain("project อื่น");
  const chosen = await openMcp(folder, { control, isChosen: true });
  await chosen.call("set_override", wrong);
});

it("says so when the mock server cannot take the new files", async () => {
  const folder = await shopCopy();
  const { control } = await serve(folder, true);
  const { call, refusal } = await openMcp(folder, { control });
  const override = { mock: "get-cart", response: "error-500" };
  expect(await refusal("set_override", override)).toContain("อ่านอย่างเดียว");
  let isBroken = false;
  const failing = await openMcp(folder, {
    connect: async () => {
      if (isBroken) throw new Error("no connection");
      return new ControlClient(control);
    },
  });
  await call("list_mocks");
  isBroken = true;
  expect(
    await failing.call("connect_wire", {
      mock: "get-cart",
      matcher: null,
      response: "slow",
    }),
  ).toContain("ยังไม่ใช้ไฟล์ใหม่: no connection");
});

it("writes every command to a log that git ignores", async () => {
  const folder = await shopCopy();
  const { text } = fileIn(folder);
  const { call, refusal } = await openMcp(folder);
  await call("list_mocks");
  await refusal("get_mock", { mock: "nope" });
  const [day] = await readdir(join(folder, ".mockvia/mcp-log"));
  const lines = (await text(`.mockvia/mcp-log/${day}`)).trim().split("\n");
  expect(lines.map((line) => JSON.parse(line))).toMatchObject([
    { tool: "list_mocks", ok: true, result: expect.stringMatching(/…$/) },
    { tool: "get_mock", arguments: { mock: "nope" }, ok: false },
  ]);
  expect(await text(".mockvia/.gitignore")).toBe("*\n");
});

it("does not make a folder that is not there", async () => {
  const folder = join(await shopCopy(), "missing");
  const { refusal, logProblems } = await openMcp(folder);
  expect(await refusal("list_mocks")).toContain("mockvia.yaml");
  expect(logProblems).toEqual([expect.stringContaining("ENOENT")]);
  await expect(readdir(folder)).rejects.toThrow("ENOENT");
});

it("answers over streams until the client leaves or it is stopped", async () => {
  const folder = await shopCopy();
  const open = (stopped: Promise<void>) => {
    const input = new PassThrough();
    const output = new PassThrough();
    const options = {
      folder,
      version: "1",
      connect: async () => new ControlClient(),
      onLogProblem: () => {},
    };
    return {
      input,
      output,
      served: serveMcp(options, { input, output }, stopped),
    };
  };
  const { input, output, served } = open(new Promise(() => {}));
  const hello = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  };
  input.write(`${JSON.stringify(hello)}\n`);
  const [line] = await output.take(1).toArray();
  expect(JSON.parse(String(line)).result).toMatchObject({
    serverInfo: { name: "mockvia" },
    instructions: expect.stringContaining("list_mocks"),
  });
  input.end();
  await served;
  await open(Promise.resolve()).served;
});
