import { once } from "node:events";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../src/run.js";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0)) await undo();
});

const api = (properties: object, required: string[] = []) =>
  JSON.stringify({
    openapi: "3.0.3",
    paths: {
      "/user": {
        get: {
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: { type: "object", required, properties },
                },
              },
            },
          },
        },
      },
    },
  });

const text = { type: "string" };

async function project(config = "openapi: api.json", url = "/user") {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-cli-"));
  cleanups.push(() => rm(folder, { recursive: true, force: true }));
  await mkdir(join(folder, "routes"));
  await writeFile(join(folder, "mockvia.yaml"), `name: shop\n${config}\n`);
  await writeFile(join(folder, "api.json"), api({ name: text, role: text }));
  await writeFile(
    join(folder, "routes/user.yaml"),
    `id: user\nmethod: GET\nurl: ${url}\ndefault: ok\nresponses: { ok: { body: { name: Ann, role: qa } } }\n`,
  );
  const mockvia = async (...args: string[]) => {
    const out: string[] = [];
    const errors: string[] = [];
    const code = await run(args, {
      folder,
      env: {},
      print: (line) => out.push(line),
      printError: (line) => errors.push(line),
      untilStopped: async () => {},
    });
    return { code, out: out.join("\n"), errors: errors.join("\n") };
  };
  return { folder, mockvia };
}

describe("mockvia drift", () => {
  it("names the mock and the field that OpenAPI dropped, and fails", async () => {
    const { folder, mockvia } = await project();
    expect(await mockvia("drift")).toMatchObject({
      code: 0,
      out: expect.stringContaining("✓ user > ok"),
    });
    await writeFile(join(folder, "api.json"), api({ name: text }));
    const { code, out } = await mockvia("drift", folder);
    expect(code).toBe(1);
    expect(out).toContain("✗ user > ok");
    expect(out).toContain("role");
  });

  it("explains every kind of change", async () => {
    const { folder, mockvia } = await project("");
    await writeFile(
      join(folder, "new.json"),
      api({ name: { type: "integer" }, id: text, note: text, role: text }, [
        "id",
      ]),
    );
    const { code, out } = await mockvia("drift", "--openapi", "new.json");
    expect(code).toBe(1);
    expect(out).toContain("name เป็น string แต่ควรเป็น number");
    expect(out).toContain("mock ไม่มี id (string)\n");
    expect(out).toContain("mock ไม่มี note (string) แต่ไม่บังคับ");
    const wrong = await mockvia("drift", "--openapi", "https://127.0.0.1:1/a");
    expect(wrong).toMatchObject({ code: 2 });
  });

  it("asks the real API with --live", async () => {
    const server = createServer((_request, response) => {
      response.setHeader("Content-Type", "application/json");
      response.end('"other"');
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    cleanups.push(() => {
      server.closeAllConnections();
      server.close();
    });
    const { port } = server.address() as AddressInfo;
    const { mockvia } = await project(
      `proxy: { target: "http://127.0.0.1:${port}" }`,
    );
    const { code, out } = await mockvia("drift", "--live");
    expect(code).toBe(1);
    expect(out).toContain("body ทั้งก้อน เป็น object แต่ควรเป็น string");
    expect(out).not.toContain("OpenAPI");
  });

  it("finds the example project up to date", async () => {
    const { folder, mockvia } = await project();
    const example = new URL("../../../examples/shop-demo", import.meta.url);
    const copy = join(folder, "example");
    await cp(fileURLToPath(example), copy, { recursive: true });
    const { code, out } = await mockvia("drift", copy);
    expect(code).toBe(0);
    expect(out).toContain("ตรง 19, ไม่ตรง 0, ตรวจไม่ได้ 0");
  });

  it("fails when nothing could be checked", async () => {
    const { mockvia } = await project("openapi: api.json", "/user/*");
    expect(await mockvia("drift")).toMatchObject({
      code: 2,
      out: expect.stringContaining("? user > ok: "),
    });
  });

  it("tells what is wrong with the project or the options", async () => {
    const { mockvia } = await project("");
    for (const args of [["drift"], ["drift", "none"], ["drift", "--what"]]) {
      const { code, errors } = await mockvia(...args);
      expect(code).toBe(2);
      expect(errors).toMatch(/\p{Script=Thai}/u);
    }
  });
});

it("shows how to use it", async () => {
  const { mockvia } = await project();
  expect(await mockvia()).toMatchObject({ code: 0 });
  expect(await mockvia("--help")).toMatchObject({ code: 0 });
  expect((await mockvia("drift", "-h")).out).toContain("--live");
  expect(await mockvia("what")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("what"),
  });
});
