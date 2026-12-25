import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { MockviaError } from "@mockvia/schema";
import { afterEach, describe, expect, it } from "vitest";
import {
  locationOf,
  nameOfSource,
  openApiDocument,
  readImport,
} from "../src/index.js";
import { answering, filesIn, importOf, openApi } from "./files.js";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const undo of cleanups.splice(0)) undo();
});

async function serve(files: Record<string, unknown>) {
  const asked: string[] = [];
  const server = createServer(({ url = "" }, response) => {
    asked.push(url);
    const file = files[url];
    response.statusCode = file === undefined ? 404 : 200;
    response.end(typeof file === "string" ? file : JSON.stringify(file ?? {}));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, asked };
}

const bodyFrom = ($ref: string) =>
  openApi({ "/a": { get: answering({ $ref }) } });

describe("a source", () => {
  it("can be a URL, and follows $ref on the same server", async () => {
    const { origin } = await serve({
      "/api.json": bodyFrom("user.json"),
      "/user.json": { properties: { name: { example: "Ann" } } },
    });
    const { mocks } = await readImport(`${origin}/api.json`, { mocks: [] });
    expect(mocks[0]?.mock.responses.ok?.body).toEqual({ name: "Ann" });
  });

  it("does not reach another server or the computer's own files", async () => {
    const other = await serve({ "/secret.json": { const: "leak" } });
    const folder = await filesIn({
      "secret.json": { const: "leak" },
      "api.json": bodyFrom(`${other.origin}/secret.json`),
    });
    const { origin } = await serve({
      "/web.json": bodyFrom(`${other.origin}/secret.json`),
      "/file.json": bodyFrom(`file://${join(folder, "secret.json")}`),
    });
    for (const location of [
      `${origin}/web.json`,
      `${origin}/file.json`,
      join(folder, "api.json"),
    ]) {
      const read = await readImport(location, { mocks: [] });
      expect(read.problems).toHaveLength(1);
      expect(JSON.stringify(read.mocks)).not.toContain("leak");
    }
    expect(other.asked).toEqual([]);
  });

  it("tells why it could not be read", async () => {
    const { origin } = await serve({});
    const folder = await filesIn({ "bad.yaml": "a: [", "other.json": {} });
    for (const location of [
      `${origin}/none.json`,
      "http://127.0.0.1:1/api.json",
      join(folder, "none.json"),
      join(folder, "bad.yaml"),
      join(folder, "other.json"),
    ]) {
      await expect(readImport(location, { mocks: [] })).rejects.toBeInstanceOf(
        MockviaError,
      );
    }
    await expect(importOf([1])).rejects.toThrow("OpenAPI");
  });

  it("must be OpenAPI when it is used for comparing", async () => {
    const schema = "https://schema.postman.com/collection/v2.1.0/c.json";
    const folder = await filesIn({
      "c.json": { info: { schema }, item: [] },
      "api.json": openApi({ "/a": { get: answering({}) } }),
    });
    await expect(openApiDocument(join(folder, "c.json"))).rejects.toThrow(
      "Postman",
    );
    const document = await openApiDocument(join(folder, "api.json"));
    expect(document.operations).toHaveLength(1);
  });

  it("has a place and a name", () => {
    expect(locationOf("/p", "https://a.b/c.json")).toBe("https://a.b/c.json");
    expect(locationOf("/p", "/c.json")).toBe(resolve("/c.json"));
    expect(nameOfSource("https://a.b/c.json")).toBe("https://a.b/c.json");
    expect(nameOfSource(join("a", "c.json"))).toBe("c.json");
  });
});
