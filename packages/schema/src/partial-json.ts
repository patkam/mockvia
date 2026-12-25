import {
  anyItem,
  type FieldPath,
  fieldPathProblem,
  parseFieldPath,
} from "./field-path.js";
import type { ConditionValue } from "./mock-file.js";

export interface PartialJson {
  fields: Record<string, ConditionValue>;
  problems: string[];
}

function isCondition(value: object): boolean {
  const keys = Object.keys(value);
  return (
    typeof (value as { regex?: unknown }).regex === "string" &&
    keys.every((key) => key === "regex" || key === "ignoreCase")
  );
}

export function fieldsFromJson(json: unknown): PartialJson {
  const fields: Record<string, ConditionValue> = {};
  const problems: string[] = [];

  const visit = (value: unknown, path: string): void => {
    if (value === null || typeof value !== "object") {
      if (path === "") {
        problems.push("ต้องเป็น object หรือ array ของ JSON");
        return;
      }
      fields[path] = value as ConditionValue;
      return;
    }
    if (path !== "" && isCondition(value)) {
      fields[path] = value as ConditionValue;
      return;
    }
    const entries = Object.entries(value);
    if (entries.length === 0 && path !== "") fields[path] = { exists: true };
    for (const [key, item] of entries) {
      if (Array.isArray(value)) {
        visit(item, `${path}[${key}]`);
      } else if (key === "" || /[.[\]]/.test(key)) {
        problems.push(
          `ใช้ key "${key}" เป็นเงื่อนไขไม่ได้ เพราะว่างหรือมี . [ ] อยู่ในชื่อ`,
        );
      } else {
        visit(item, path === "" ? key : `${path}.${key}`);
      }
    }
  };

  visit(json, "");
  return { fields, problems };
}

export interface JsonFields {
  json: unknown;
  left: string[];
}

function toJson(value: ConditionValue): unknown {
  return value !== null && typeof value === "object" && "exists" in value
    ? {}
    : value;
}

function put(root: unknown[], path: FieldPath, value: unknown): boolean {
  let holder = root as unknown as Record<string, unknown>;
  let key = "0";
  for (const step of path) {
    if (step === anyItem) return false;
    const inList = typeof step === "number";
    if (!Object.hasOwn(holder, key)) holder[key] = inList ? [] : {};
    const next = holder[key];
    if (next === null || typeof next !== "object") return false;
    if (Array.isArray(next) !== inList) return false;
    if (Array.isArray(next) && (step as number) > next.length) return false;
    holder = next as Record<string, unknown>;
    key = String(step);
  }
  if (Object.hasOwn(holder, key)) return false;
  Object.defineProperty(holder, key, {
    value,
    configurable: true,
    enumerable: true,
    writable: true,
  });
  return true;
}

export function jsonFromFields(
  fields: Readonly<Record<string, ConditionValue>>,
): JsonFields {
  let root: unknown[] = [];
  const left: string[] = [];
  for (const [name, value] of Object.entries(fields)) {
    const next = structuredClone(root);
    const written =
      !fieldPathProblem(name) &&
      put(next, parseFieldPath(name), toJson(value)) &&
      sameConditions(fieldsFromJson(next[0]).fields, fields, name);
    if (written) root = next;
    else left.push(name);
  }
  return { json: root[0] ?? {}, left };
}

function sameConditions(
  read: Record<string, ConditionValue>,
  wanted: Readonly<Record<string, ConditionValue>>,
  added: string,
): boolean {
  return (
    Object.hasOwn(read, added) &&
    Object.entries(read).every(
      ([name, value]) =>
        Object.hasOwn(wanted, name) &&
        JSON.stringify(value) === JSON.stringify(wanted[name]),
    )
  );
}
