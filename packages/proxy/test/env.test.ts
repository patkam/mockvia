import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  fillHeaders,
  missingVariables,
  readEnv,
  saveVariable,
  variableFor,
} from "../src/index.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-env-"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const read = (name: string) => readFile(join(folder, name), "utf8");

test("only .env and shared variables with the prefix can be used", async () => {
  expect(await readEnv(folder)).not.toHaveProperty("PATH");
  await writeFile(join(folder, ".env"), "TOKEN=file\nMOCKVIA_A=file\n");
  vi.stubEnv("MOCKVIA_A", "shared");
  vi.stubEnv("OTHER_SECRET", "x");
  const env = await readEnv(folder);
  expect(env).toMatchObject({ TOKEN: "file", MOCKVIA_A: "shared" });
  expect(env).not.toHaveProperty("OTHER_SECRET");
});

test("headers are filled, and what is missing is named once", () => {
  const headers = {
    A: `Bearer \${TOKEN}`,
    B: `\${GONE}-\${GONE}`,
    C: "plain",
  };
  expect(missingVariables(headers, { TOKEN: "t" })).toEqual(["GONE"]);
  expect(fillHeaders(headers, { TOKEN: "t", GONE: "g" })).toEqual({
    A: "Bearer t",
    B: "g-g",
    C: "plain",
  });
  expect(variableFor("X-Api-Key")).toBe("MOCKVIA_X_API_KEY");
});

test("a saved value replaces the old one, keeps the rest and stays out of git", async () => {
  await writeFile(join(folder, ".env"), "# team\nKEEP=1\nA=old");
  await writeFile(join(folder, ".gitignore"), "dist");
  expect(await saveVariable(folder, "A", 'it\'s $5 "x" #1')).toBe(true);
  expect(await saveVariable(folder, "B", "b")).toBe(true);
  expect(await readEnv(folder)).toMatchObject({
    KEEP: "1",
    A: 'it\'s $5 "x" #1',
    B: "b",
  });
  expect(await read(".env")).toContain("# team\n");
  expect(await read(".env")).not.toContain("old");
  expect(await read(".gitignore")).toBe("dist\n.env\n");
  if (process.platform !== "win32") {
    expect((await stat(join(folder, ".env"))).mode & 0o777).toBe(0o600);
  }
});

test("a value that .env cannot hold is refused before anything is written", async () => {
  expect(await saveVariable(folder, "A", "'\"`")).toBe(false);
  await expect(read(".env")).rejects.toThrow("ENOENT");
});
