import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { commands } from "../src/run.js";

test.each(["en", "th"])(
  "the reference in %s has every command and its options",
  async (language) => {
    const file = `../../../docs/${language}/reference-cli.md`;
    const text = await readFile(new URL(file, import.meta.url), "utf8");
    const usages = [...text.matchAll(/^mockvia (.+)$/gm)].map(
      ([, usage = ""]) => usage,
    );
    expect(usages).toHaveLength(Object.keys(commands).length);
    for (const [name, { help }] of Object.entries(commands)) {
      const usage = usages.find((line) => line.startsWith(`${name} `)) ?? "";
      const optionsIn = (part: string) => [
        ...new Set(part.match(/--[a-z][a-z-]*/g)),
      ];
      expect([name, optionsIn(usage).toSorted()]).toEqual([
        name,
        optionsIn(help).toSorted(),
      ]);
    }
  },
);
