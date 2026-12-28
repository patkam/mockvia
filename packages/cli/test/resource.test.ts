import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cliIn } from "./open-cli.js";

const db = {
  posts: [{ id: 1, title: "One" }],
  comments: [{ id: 1, postId: 1 }],
  profile: { name: "typicode" },
};

let folder: string;
const read = (name: string) => readFile(join(folder, name), "utf8");
const saveDb = (value: unknown = db, name = "db.json") =>
  writeFile(join(folder, name), JSON.stringify(value));

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-cli-"));
  await saveDb();
});

afterEach(() => rm(folder, { recursive: true, force: true }));

async function serveDb(use: (url: string) => Promise<void>) {
  let stop = () => {};
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  const { start, out, errors } = cliIn(folder, () => stopped);
  const running = start(
    ...["serve", "--resource", "db.json", "--port", "0", "--control-port", "0"],
  );
  try {
    const url = await vi.waitFor(() => {
      const found = /Mock server\s+(\S+)/.exec(out.join("\n"))?.[1];
      if (!found) throw new Error(errors.join("\n") || "not started");
      return found;
    });
    expect(out.join("\n")).toContain(`${url}/posts`);
    await use(url);
  } finally {
    stop();
    await running;
  }
}

it("serves a db.json without a project, from the seed each time", async () => {
  const count = async (url: string) =>
    ((await (await fetch(`${url}/posts`)).json()) as unknown[]).length;
  await serveDb(async (url) => {
    const { status } = await fetch(`${url}/posts`, {
      method: "POST",
      body: JSON.stringify({ title: "Two" }),
    });
    expect(status).toBe(201);
    expect(await count(url)).toBe(2);
  });
  await serveDb(async (url) => expect(await count(url)).toBe(1));
  expect(JSON.parse(await read("db.json"))).toEqual(db);
});

it("refuses --resource together with a folder or git", async () => {
  const { mockvia } = cliIn(folder);
  for (const more of [["."], ["--git-url", "https://example.com/a.git"]]) {
    const { code, errors } = await mockvia(
      ...["serve", "--resource", "db.json", ...more],
    );
    expect(code).toBe(2);
    expect(errors).toContain("--resource");
  }
});

it("creates a project from a db.json", async () => {
  const { mockvia } = cliIn(folder);
  const place = join(folder, "shop");
  const dry = await mockvia("import", "db.json", "shop", "--dry-run");
  expect(dry.out).toContain("+ /posts (1 รายการ)");
  expect(dry.out).toContain("+ /profile (object)");
  expect(dry.out).toContain("ยังไม่ได้บันทึก");
  const { code, out } = await mockvia(
    ...["import", "db.json", "shop", "--prefix", "/api"],
  );
  expect(code).toBe(0);
  expect(out).toContain(`สร้าง project ใหม่ที่ ${place}`);
  expect(JSON.parse(await read("shop/resources/db.json"))).toEqual(db);
  expect(await read("shop/mockvia.yaml")).toContain("prefix: /api");
});

it("replaces the data of a resource only with --overwrite", async () => {
  const { mockvia } = cliIn(folder);
  await mockvia("import", "db.json", "shop", "--prefix", "/api");
  await writeFile(
    join(folder, "shop/mockvia.yaml"),
    `${await read("shop/mockvia.yaml")}presets: { p: { get-api-comments: resource } }\n`,
  );
  await saveDb({ posts: [] });
  const again = await mockvia("import", "db.json", "shop");
  expect(again.code).toBe(2);
  expect(again.errors).toContain("--overwrite");
  const { code, out } = await mockvia(
    "import",
    "db.json",
    "shop",
    "--overwrite",
  );
  expect(code).toBe(0);
  expect(out).toContain("+ /api/posts");
  expect(out).toContain("ออกจาก preset p");
  expect(JSON.parse(await read("shop/resources/db.json"))).toEqual({
    posts: [],
  });
});

it("refuses a wrong prefix, wrong data, and --prefix for other files", async () => {
  const { mockvia } = cliIn(folder);
  const wrong = await mockvia("import", "db.json", "shop", "--prefix", "api");
  expect(wrong.code).toBe(2);
  expect(wrong.errors).toContain("--prefix");
  await saveDb({ posts: [{ id: 1 }, { id: 1 }] });
  expect((await mockvia("import", "db.json", "shop")).code).toBe(2);
  await saveDb({ openapi: "3.0.0", info: { title: "a" }, paths: {} }, "a.json");
  const other = await mockvia("import", "a.json", "shop", "--prefix", "/api");
  expect(other.errors).toContain("--prefix ใช้ได้เฉพาะ");
});
