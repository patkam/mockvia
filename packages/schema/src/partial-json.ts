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
