import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { english, translate } from "../src/index.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const thai = /\p{Script=Thai}/u;

function templateOf(node: ts.Node): string | undefined {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (!ts.isTemplateExpression(node)) return undefined;
  const parts = node.templateSpans.map(
    ({ literal }, index) => `{${index}}${literal.text}`,
  );
  return [node.head.text, ...parts].join("");
}

function isDescription({ parent }: ts.Node): boolean {
  return (
    ts.isCallExpression(parent) &&
    ts.isPropertyAccessExpression(parent.expression) &&
    parent.expression.name.text === "describe"
  );
}

function thaiTexts(name: string): string[] {
  const folder = join(root, name, "src");
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const text = templateOf(node);
    if (text !== undefined && thai.test(text) && !isDescription(node)) {
      found.push(text);
    }
    ts.forEachChild(node, visit);
  };
  for (const file of readdirSync(folder).filter((n) => n.endsWith(".ts"))) {
    const text = readFileSync(join(folder, file), "utf8");
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  }
  return found;
}

const sources = [
  "packages/schema",
  "packages/proxy",
  "packages/engine",
  "packages/importers",
  "packages/drift",
  "packages/edits",
  "apps/engine-host",
];
const sent = sources.flatMap(thaiTexts);

describe("the English catalogue", () => {
  it("has every Thai message that the engine sends, and no other", () => {
    expect(sent.length).toBeGreaterThan(100);
    expect(Object.keys(english).toSorted()).toEqual(
      [...new Set(sent)].toSorted(),
    );
  });

  it("is in English and keeps every value", () => {
    const slots = (text: string) => text.match(/\{\d\}/g)?.sort() ?? [];
    for (const [key, text] of Object.entries(english)) {
      expect(text).not.toMatch(thai);
      expect(slots(text)).toEqual(slots(key));
    }
  });
});

describe("translate", () => {
  it.each([
    ['ต้องเป็น "18" แต่ได้ "20"', 'Expected "18", but got "20"'],
    [
      "regex ผิด: missing closing ) ตรง (a",
      "The regular expression is wrong: missing closing ) at (a",
    ],
    ['"port" ต้องเป็นจำนวนเต็ม', '"port" Must be a whole number'],
    [
      'store "cart": ต้องเป็นรายการ เช่น [{ "id": 1 }]',
      'store "cart": Must be a list, such as [{ "id": 1 }]',
    ],
    [
      'ไม่มี mock "ab" ที่มีคือ abc หมายถึง "abc" ใช่ไหม',
      'There is no mock "ab". Available: abc Did you mean "abc"?',
    ],
    ["ข้อความที่ไม่รู้จัก", "ข้อความที่ไม่รู้จัก"],
    ["listen EIO", "listen EIO"],
  ])("turns %s into English", (text, expected) => {
    expect(translate(text, "en")).toBe(expected);
    expect(translate(text, "th")).toBe(text);
  });
});
