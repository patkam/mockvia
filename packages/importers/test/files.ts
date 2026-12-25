import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach } from "vitest";
import { type ImportOptions, readImport } from "../src/index.js";

const folders: string[] = [];

afterEach(async () => {
  for (const folder of folders.splice(0)) {
    await rm(folder, { recursive: true, force: true });
  }
});

export async function filesIn(files: Record<string, unknown>) {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-import-"));
  folders.push(folder);
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(folder, name)), { recursive: true });
    const text =
      typeof content === "string" ? content : JSON.stringify(content);
    await writeFile(join(folder, name), text);
  }
  return folder;
}

export async function importOf(
  content: unknown,
  options: Partial<ImportOptions> = {},
) {
  const folder = await filesIn({ "source.json": content });
  return readImport(join(folder, "source.json"), { mocks: [], ...options });
}

export const openApi = (
  paths: Record<string, unknown>,
  more: Record<string, unknown> = {},
) => ({ openapi: "3.0.3", info: { title: "Shop" }, paths, ...more });

export const answering = (schema: unknown, more: object = {}) => ({
  responses: {
    200: {
      description: "OK",
      content: { "application/json": { schema, ...more } },
    },
  },
});
