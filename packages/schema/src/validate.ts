import type { z } from "zod";
import { type Diagnostic, MockviaError } from "./diagnostics.js";
import { closest, didYouMean } from "./suggest.js";
import type { Path, YamlSource } from "./yaml-source.js";

type Issue = z.core.$ZodIssue;

const typeNames: Record<string, string> = {
  string: "ข้อความ",
  number: "ตัวเลข",
  int: "จำนวนเต็ม",
  boolean: " true หรือ false",
  array: "รายการ (ขึ้นต้นแต่ละข้อด้วย -)",
  object: "ชุดของ field",
  record: "ชุดของ field",
};

function valueAt(root: unknown, path: Path): unknown {
  return path.reduce<unknown>(
    (value, key) =>
      (value as Record<PropertyKey, unknown> | null | undefined)?.[key],
    root,
  );
}

function isMissing(issue: Issue, input: unknown): boolean {
  return issue.path.length > 0 && valueAt(input, issue.path) === undefined;
}

function describe(issue: Issue, input: unknown): string {
  switch (issue.code) {
    case "invalid_type": {
      if (issue.expected === "never") return issue.message;
      const value = valueAt(input, issue.path);
      const quote =
        issue.expected === "string" &&
        (typeof value === "number" || typeof value === "boolean")
          ? ` ใส่เครื่องหมายคำพูดครอบ เช่น "${value}"`
          : "";
      return `ต้องเป็น${typeNames[issue.expected] ?? ` ${issue.expected}`}${quote}`;
    }
    case "invalid_value":
      return `ต้องเป็น ${issue.values.map(String).join(", ")}`;
    case "too_small":
      return issue.origin === "string" || issue.origin === "array"
        ? "ต้องไม่ว่าง"
        : `ต้องไม่น้อยกว่า ${issue.minimum}`;
    case "too_big":
      return `ต้องไม่เกิน ${issue.maximum}`;
    default:
      return issue.message === "Invalid input" ? "ค่านี้ใช้ไม่ได้" : issue.message;
  }
}

function closestBranch(branches: Issue[][]): Issue[] | undefined {
  return branches
    .filter(
      (branch) =>
        !branch.some(
          ({ code, path }) => code === "invalid_type" && path.length === 0,
        ),
    )
    .sort((left, right) => left.length - right.length)[0];
}

function explainedByTypo(
  issue: Issue,
  issues: readonly Issue[],
  knownKeys: readonly string[],
): boolean {
  const owner = issue.path.slice(0, -1).join("\n");
  return issues.some(
    (other) =>
      other.code === "unrecognized_keys" &&
      other.path.join("\n") === owner &&
      other.keys.some((key) => closest(key, knownKeys) !== undefined),
  );
}

function toDiagnostics(
  source: YamlSource,
  issues: readonly Issue[],
  input: unknown,
  base: Path,
  knownKeys: readonly string[],
): Diagnostic[] {
  return issues.flatMap((issue) => {
    const path = [...base, ...issue.path];
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) =>
        source.atKey(
          [...path, key],
          knownKeys.includes(key)
            ? `field "${key}" ใช้ตรงนี้ไม่ได้`
            : `field "${key}" ไม่รู้จัก${didYouMean(key, knownKeys)}`,
        ),
      );
    }
    const name = String(path.at(-1) ?? "");
    if (issue.code === "invalid_key") {
      const [first] = issue.issues;
      return [
        source.atKey(path, `"${name}" ${first ? describe(first, name) : ""}`),
      ];
    }
    if (isMissing(issue, input)) {
      return explainedByTypo(issue, issues, knownKeys)
        ? []
        : [source.at(path, `ต้องมี field "${name}"`)];
    }
    if (issue.code === "invalid_union") {
      const branch = closestBranch(issue.errors);
      if (branch) {
        const inner = valueAt(input, issue.path);
        return toDiagnostics(source, branch, inner, path, knownKeys);
      }
    }
    const label = path.length > 0 ? `"${name}" ` : "";
    return [source.at(path, `${label}${describe(issue, input)}`)];
  });
}

function checkVersion(source: YamlSource, newest: number): void {
  const { schemaVersion: version } = (source.value ?? {}) as {
    schemaVersion?: unknown;
  };
  if (typeof version === "number" && version > newest) {
    throw new MockviaError([
      source.at(
        ["schemaVersion"],
        `ไฟล์นี้ใช้รูปแบบเวอร์ชัน ${version} แต่ Mockvia ตัวนี้รองรับถึง ${newest} ให้อัปเดต Mockvia`,
      ),
    ]);
  }
}

export function validate<Schema extends z.ZodType>(
  source: YamlSource,
  schema: Schema,
  knownKeys: readonly string[],
  newest: number,
): z.output<Schema> {
  checkVersion(source, newest);
  const result = schema.safeParse(source.value);
  if (result.success) return result.data;
  throw new MockviaError(
    toDiagnostics(source, result.error.issues, source.value, [], knownKeys),
  );
}
