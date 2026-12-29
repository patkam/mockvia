import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startProject } from "@mockvia/engine";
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

it("imports a HAR file and answers as the real API did", async () => {
  const { mockvia, folder } = await openImport();
  const sent = (url: string, password?: string) => ({
    request: {
      method: password ? "POST" : "GET",
      url,
      headers: [],
      ...(password && {
        postData: {
          mimeType: "application/json",
          text: JSON.stringify({ user: "ann", password }),
        },
      }),
    },
    response: {
      status: password === "bad" ? 401 : 200,
      headers: [{ name: "Content-Type", value: "application/json" }],
      content: { size: 2, mimeType: "application/json", text: "{}" },
    },
  });
  const har = {
    log: {
      entries: [
        sent("https://a.test/api/sign-in", "good"),
        sent("https://a.test/api/sign-in", "bad"),
        sent("https://a.test/api/things/1"),
        sent("https://a.test/api/things/2"),
        sent("https://b.test/hit"),
        { ...sent("https://a.test/"), _resourceType: "document" },
      ],
    },
  };
  await writeFile(join(folder, "shop.har"), JSON.stringify(har));
  const seen = await mockvia("import", "shop.har", "--dry-run");
  expect(seen.out).toContain("a.test (4), b.test (1)");
  expect(seen.out).toContain("ข้าม 1 request");
  expect(seen.out).toContain("--merge-ids ได้: GET /api/things/:id");

  const { code, out } = await mockvia(
    ...["import", "shop.har", "--host", "a.test", "--path", "/api"],
    "--merge-ids",
  );
  expect(code).toBe(0);
  expect(out).toContain("สร้าง 2 mock, 3 response, 2 matcher");
  const server = await startProject(folder, {
    settings: { port: 0 },
    isWatched: false,
  });
  const answer = async (password: string) => {
    const { status } = await fetch(`${server.url}/api/sign-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: "ann", password }),
    });
    return status;
  };
  expect([await answer("good"), await answer("bad")]).toEqual([200, 401]);
  await server.close();
});

it("refuses the HAR options for other files", async () => {
  const { mockvia } = await openImport();
  expect(await mockvia("import", "api.json", "--host", "a")).toMatchObject({
    code: 2,
    errors: expect.stringContaining("HAR"),
  });
});

it("imports a GraphQL schema and finds the mocks that it left behind", async () => {
  const { mockvia, folder, read } = await openImport();
  const schema = (fields: string) =>
    writeFile(
      join(folder, "shop.graphql"),
      `type Query { me: User } type User { ${fields} }`,
    );
  await schema("id: ID! name: String");
  const { code, out } = await mockvia(
    ...["import", "shop.graphql", "--graphql-url", "/api"],
  );
  expect(code).toBe(0);
  expect(out).toContain("+ query { me } /api (query-me)");
  expect(await read("query-me.yaml")).toContain("field: me");
  expect(
    await mockvia("import", "api.json", "--graphql-url", "/api"),
  ).toMatchObject({ code: 2, errors: expect.stringContaining("GraphQL") });

  const project = join(folder, "mockvia.yaml");
  const settings = (await readFile(project, "utf8")).replace(
    "graphql: schema.graphql",
    "graphql: shop.graphql",
  );
  await writeFile(project, settings);
  await schema("id: ID!");
  const checked = await mockvia("drift");
  expect(checked.code).toBe(1);
  expect(checked.out).toContain("GraphQL schema");
  expect(checked.out).toContain("✗ query-me > ok");
  await writeFile(project, settings.replace(/^openapi:.*$/m, ""));
  expect((await mockvia("drift")).out).toContain("เทียบกับ GraphQL schema");
});
