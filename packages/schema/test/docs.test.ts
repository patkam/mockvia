import { readdir, readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import {
  mockFileKeys,
  parseMock,
  parseProject,
  projectFileKeys,
} from "../src/index.js";

const docs = new URL("../../../docs/", import.meta.url);
const page = (path: string) => readFile(new URL(path, docs), "utf8");

describe.each(["en", "th"])("the docs in %s", (language) => {
  test("name every key of the project files", async () => {
    const text = await page(`${language}/reference-files.md`);
    const keys = [...mockFileKeys, ...projectFileKeys];
    const missing = keys.filter(
      (key) => !new RegExp(`\\b${key}\\b`).test(text),
    );
    expect(missing).toEqual([]);
  });

  test("show only project files that open", async () => {
    const texts = await Promise.all(
      (await readdir(new URL(language, docs))).map((file) =>
        page(`${language}/${file}`),
      ),
    );
    const examples = texts.flatMap((text) =>
      [...text.matchAll(/^```yaml\n(.*?)^```/gms)].map(([, yaml = ""]) => yaml),
    );
    const mocks = examples.filter((yaml) => /^method:/m.test(yaml));
    const projects = examples.filter((yaml) => /^name:/m.test(yaml));
    expect(mocks).toHaveLength(2);
    expect(projects).toHaveLength(3);
    for (const yaml of mocks) {
      expect(parseMock("users-search.yaml", yaml).warnings).toEqual([]);
    }
    for (const yaml of projects) parseProject("mockvia.yaml", yaml);
  });

  test("show parts of a mock that open", async () => {
    const responses = await page(`${language}/responses.md`);
    const matchers = await page(`${language}/matchers.md`);
    const [, , groups = ""] = matchers.split(/^```yaml\n/m);
    parseMock(
      "groups.yaml",
      `id: groups\nmethod: POST\nurl: /search\nresponses: { vip: {} }\n${groups.split("```")[0]}`,
    );
    const part = (text: string) => /^```yaml\n(.*?)^```/ms.exec(text)?.[1];
    parseMock(
      "post-cart.yaml",
      `id: post-cart\nmethod: POST\nurl: /cart\nstate: cart\n${part(responses)}`,
    );
    parseMock(
      "search.yaml",
      `id: search\nmethod: POST\nurl: /search\nresponses: { vip: {} }\n${part(matchers)}`,
    );
  });
});
