import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { cliIn, shopCopy } from "./open-cli.js";

async function openImport() {
  const folder = await shopCopy();
  await writeFile(
    join(folder, "api.json"),
    JSON.stringify({
      openapi: "3.0.3",
      info: { title: "Shop" },
      servers: [{ url: "https://api.example.com/v1" }],
      paths: {
        "/orders": { post: { responses: { 201: { description: "x" } } } },
        "/items": { get: { responses: { 200: { description: "x" } } } },
      },
    }),
  );
  const routes = async () => (await readdir(join(folder, "routes"))).sort();
  const read = (name: string) => readFile(join(folder, "routes", name), "utf8");
  return { folder, routes, read, ...cliIn(folder) };
}

it("shows what an import would do without saving", async () => {
  const { mockvia, routes } = await openImport();
  const before = await routes();
  const { code, out } = await mockvia(
    ...["import", "api.json", "--no-base-path", "--dry-run"],
  );
  expect(code).toBe(0);
  expect(out).toContain("+ GET /items");
  expect(out).toContain("= POST /orders (post-orders) มีอยู่แล้ว จึงข้าม");
  expect(out).toContain("จะสร้าง 1 mock");
  expect(await routes()).toEqual(before);
});

it("adds new mocks and leaves the ones that exist", async () => {
  const { mockvia, routes, read } = await openImport();
  const before = await routes();
  const orders = await read("post-orders.yaml");
  expect((await mockvia("import", "api.json", "--no-base-path")).code).toBe(0);
  expect((await routes()).length).toBe(before.length + 1);
  expect(await read("post-orders.yaml")).toBe(orders);
});

it("replaces mocks with --overwrite and cleans the presets", async () => {
  const { mockvia, read, folder } = await openImport();
  const { code, out } = await mockvia(
    ...["import", "api.json", folder, "--no-base-path", "--overwrite"],
  );
  expect(code).toBe(0);
  expect(out).toContain("~ POST /orders");
  expect(out).toContain("ระบบล่ม");
  expect(await read("post-orders.yaml")).toContain("201");
  const project = await readFile(join(folder, "mockvia.yaml"), "utf8");
  expect(project).not.toContain("post-orders");
});

it("puts the path of the server in front with --base-path", async () => {
  const { mockvia } = await openImport();
  const { out } = await mockvia(
    ...["import", "api.json", "--base-path", "--dry-run"],
  );
  expect(out).toContain("+ GET /v1/items");
});

it("fails when the file has nothing to import", async () => {
  const { mockvia, folder } = await openImport();
  await writeFile(
    join(folder, "empty.json"),
    '{ "openapi": "3.0.3", "info": { "title": "x" }, "paths": {} }',
  );
  expect((await mockvia("import", "empty.json")).code).toBe(2);
  expect(await mockvia("import", "none.json")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("none.json"),
  });
});
