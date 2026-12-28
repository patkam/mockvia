import { defaultFakeNumbers, type FakeValue, fakeKinds } from "./fake.js";
import {
  anyItem,
  type FieldPath,
  fieldPathProblem,
  parseFieldPath,
} from "./field-path.js";
import { didYouMean } from "./suggest.js";

export type TemplateExpression =
  | { source: "body"; path: FieldPath }
  | { source: "query" | "params" | "headers"; name: string }
  | { source: "now" | "uuid" }
  | ({ source: "fake" } & FakeValue)
  | { source: "text"; value: string }
  | { source: "state"; store: string; read: "list" }
  | { source: "state"; store: string; read: "count" }
  | {
      source: "state";
      store: string;
      read: "item";
      key: TemplateExpression;
      path: FieldPath;
    };

export interface TemplateSlot {
  text: string;
  expression: TemplateExpression;
  fallback?: unknown;
}

export type TemplatePart = string | TemplateSlot;

export interface TemplateText {
  path: PropertyKey[];
  text: string;
}

const sources = [
  "body",
  "query",
  "params",
  "headers",
  "state",
  "fake",
  "now",
  "uuid",
];
const open = "{{";
const close = "}}";
const escapedOpen = "\\{{";

class TemplateSyntaxError extends Error {}

function readPath(text: string): FieldPath {
  const path = text.startsWith(".") ? text.slice(1) : text;
  const problem = fieldPathProblem(path);
  if (problem) throw new TemplateSyntaxError(problem);
  const steps = parseFieldPath(path);
  if (steps.includes(anyItem)) {
    throw new TemplateSyntaxError(
      "ใช้ [*] ใน template ไม่ได้ ให้ใส่ลำดับ เช่น items[0].id",
    );
  }
  return steps;
}

function closingBracket(text: string): number {
  let depth = 0;
  for (const [index, char] of [...text].entries()) {
    if (char === "[") depth += 1;
    if (char === "]") depth -= 1;
    if (depth === 0) return index;
  }
  throw new TemplateSyntaxError("ขาด ] ปิดท้าย key ของ state");
}

function readKey(text: string): TemplateExpression {
  if (/^\d+$/.test(text)) return { source: "text", value: text };
  const quoted = /^(["'])(.+)\1$/.exec(text)?.[2];
  return quoted === undefined
    ? readExpression(text)
    : { source: "text", value: quoted };
}

function readState(rest: string): TemplateExpression {
  const [, store, after] = /^\.([a-z0-9-]+)(.*)$/s.exec(rest) ?? [];
  if (store === undefined || after === undefined) {
    throw new TemplateSyntaxError("ต้องระบุชื่อ store เช่น state.cart");
  }
  if (after === "") return { source: "state", store, read: "list" };
  if (after === ".count") return { source: "state", store, read: "count" };
  if (!after.startsWith("[")) {
    throw new TemplateSyntaxError(
      `หลังชื่อ store ใช้ได้แค่ .count หรือ [key] เช่น state.${store}[params.id]`,
    );
  }
  const end = closingBracket(after);
  const tail = after.slice(end + 1);
  return {
    source: "state",
    store,
    read: "item",
    key: readKey(after.slice(1, end).trim()),
    path: tail === "" ? [] : readPath(tail),
  };
}

function readNumbers(text: string): { least: number; most: number } {
  if (text === "") return defaultFakeNumbers;
  const [, least, most] = /^(-?\d+)\s+(-?\d+)$/.exec(text) ?? [];
  const range = { least: Number(least), most: Number(most) };
  if (
    !Number.isSafeInteger(range.least) ||
    !Number.isSafeInteger(range.most) ||
    range.least > range.most
  ) {
    throw new TemplateSyntaxError(
      "fake.number ต้องตามด้วยจำนวนเต็มน้อยสุดและมากสุด เช่น fake.number 1 100",
    );
  }
  return range;
}

function readFake(rest: string): TemplateExpression {
  const [, name = "", after = ""] = /^\.?([\w-]*)(.*)$/s.exec(rest) ?? [];
  const kind = fakeKinds.find((known) => known === name);
  if (kind === undefined) {
    const text = `fake${rest}`;
    const known = fakeKinds.map((one) => `fake.${one}`);
    throw new TemplateSyntaxError(
      `ไม่รู้จัก "${text}"${didYouMean(`fake.${name}`, known)} ใช้ได้คือ ${known.join(", ")}`,
    );
  }
  if (kind === "number") {
    return { source: "fake", kind, ...readNumbers(after.trim()) };
  }
  if (after === "") return { source: "fake", kind };
  const source = `fake.${kind}`;
  throw new TemplateSyntaxError(`${source} ใช้เดี่ยวๆ ไม่มีอะไรต่อท้าย`);
}

function readExpression(text: string): TemplateExpression {
  const [, source = "", rest = ""] = /^([\w-]*)(.*)$/s.exec(text) ?? [];
  switch (source) {
    case "now":
    case "uuid":
      if (rest === "") return { source };
      throw new TemplateSyntaxError(`${source} ใช้เดี่ยวๆ ไม่มีอะไรต่อท้าย`);
    case "query":
    case "params":
    case "headers":
      if (/^\../s.test(rest)) return { source, name: rest.slice(1) };
      throw new TemplateSyntaxError(`ต้องระบุชื่อ เช่น ${source}.id`);
    case "body":
      return { source, path: rest === "" ? [] : readPath(rest) };
    case "state":
      return readState(rest);
    case "fake":
      return readFake(rest);
    default:
      throw new TemplateSyntaxError(
        `ไม่รู้จัก "${text}"${didYouMean(source, sources)} ใช้ได้คือ ${sources.join(", ")}`,
      );
  }
}

function readFallback(text: string): unknown {
  if (text === "") {
    throw new TemplateSyntaxError("ไม่มีค่าสำรองหลัง | เช่น {{query.page | 1}}");
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function readSlot(inner: string): TemplateSlot {
  const text = `${open}${inner}${close}`;
  const bar = inner.indexOf("|");
  const slot = {
    text,
    expression: readExpression((bar < 0 ? inner : inner.slice(0, bar)).trim()),
  };
  return bar < 0
    ? slot
    : { ...slot, fallback: readFallback(inner.slice(bar + 1).trim()) };
}

export function parseTemplate(text: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let plain = "";
  let rest = text;
  for (;;) {
    const start = rest.indexOf(open);
    if (start < 0) break;
    if (rest[start - 1] === "\\") {
      plain += rest.slice(0, start - 1) + open;
      rest = rest.slice(start + open.length);
      continue;
    }
    const end = rest.indexOf(close, start);
    if (end < 0) {
      throw new TemplateSyntaxError(
        `ขาด }} ปิดท้าย ถ้าต้องการตัวอักษร {{ จริงให้เขียน ${escapedOpen}`,
      );
    }
    plain += rest.slice(0, start);
    if (plain) parts.push(plain);
    plain = "";
    parts.push(readSlot(rest.slice(start + open.length, end)));
    rest = rest.slice(end + close.length);
  }
  plain += rest;
  if (plain || parts.length === 0) parts.push(plain);
  return parts;
}

export function templateProblem(text: string): string | undefined {
  try {
    parseTemplate(text);
    return undefined;
  } catch (error) {
    if (error instanceof TemplateSyntaxError) {
      return `template ผิด: ${error.message}`;
    }
    throw error;
  }
}

export function templateTexts(
  value: unknown,
  path: PropertyKey[] = [],
): TemplateText[] {
  if (typeof value === "string") {
    return value.includes(open) ? [{ path, text: value }] : [];
  }
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, item]) =>
    templateTexts(item, [...path, Array.isArray(value) ? Number(key) : key]),
  );
}

function storesIn(expression: TemplateExpression): string[] {
  if (expression.source !== "state") return [];
  return expression.read === "item"
    ? [expression.store, ...storesIn(expression.key)]
    : [expression.store];
}

export function storesOf(text: string): string[] {
  return parseTemplate(text).flatMap((part) =>
    typeof part === "string" ? [] : storesIn(part.expression),
  );
}
