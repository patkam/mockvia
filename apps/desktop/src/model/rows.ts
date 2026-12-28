import {
  type ConditionValue,
  type RegexCondition,
  refusedBy,
  scalarText,
} from "@mockvia/schema";

export type RowKind = "is" | "regex" | "exists" | "missing";

export interface Row {
  key: number;
  on: boolean;
  name: string;
  value: string;
  kind: RowKind;
  ignoreCase: boolean;
  not: boolean;
  note: string;
  original?: ConditionValue;
}

let lastKey = 0;

export function newKey(): number {
  lastKey += 1;
  return lastKey;
}

export function newRow(change: Partial<Row> = {}): Row {
  return {
    key: newKey(),
    on: true,
    name: "",
    value: "",
    kind: "is",
    ignoreCase: false,
    not: false,
    note: "",
    ...change,
  };
}

export function rowOf(name: string, condition: ConditionValue): Row {
  const refused = refusedBy(condition);
  if (refused !== undefined) return { ...rowOf(name, refused), not: true };
  if (condition === null || typeof condition !== "object") {
    const value = scalarText(condition) as string;
    return newRow({ name, value, original: condition });
  }
  if ("exists" in condition) {
    return newRow({ name, kind: condition.exists ? "exists" : "missing" });
  }
  const { regex, ignoreCase = false } = condition as RegexCondition;
  return newRow({ name, value: regex, kind: "regex", ignoreCase });
}

export function regexOf({
  value,
  ignoreCase,
}: Pick<Row, "value" | "ignoreCase">): RegexCondition {
  return ignoreCase ? { regex: value, ignoreCase } : { regex: value };
}

type Refusable = Exclude<ReturnType<typeof refusedBy>, undefined>;

export function conditionOf(row: Row): ConditionValue {
  const { kind, not, ...rest } = row;
  return not && (kind === "is" || kind === "regex")
    ? { not: conditionOf({ ...rest, kind, not: false }) as Refusable }
    : wantedBy(row);
}

function wantedBy(row: Row): ConditionValue {
  switch (row.kind) {
    case "exists":
      return { exists: true };
    case "missing":
      return { exists: false };
    case "regex":
      return regexOf(row);
    case "is":
      return row.original !== undefined &&
        scalarText(row.original) === row.value
        ? row.original
        : row.value;
  }
}

type Conditions = Record<string, ConditionValue>;
type Notes = Record<string, string>;

export function rowsOf(
  on: Conditions = {},
  off: Conditions = {},
  notes: Notes = {},
): Row[] {
  const read = (conditions: Conditions, isOn: boolean) =>
    Object.entries(conditions).map(([name, condition]) => ({
      ...rowOf(name, condition),
      on: isOn,
      note: notes[name] ?? "",
    }));
  return [...read(on, true), ...read(off, false)];
}

export const isNamed = ({ name }: Row) => name.trim() !== "";

export const isBlank = ({ name, value, note }: Row) =>
  name === "" && value === "" && note === "";

export function conditionsOf(rows: readonly Row[], on = true): Conditions {
  return Object.fromEntries(
    rows
      .filter((row) => row.on === on && isNamed(row))
      .map((row) => [row.name.trim(), conditionOf(row)]),
  );
}

export function notesOf(rows: readonly Row[]): Notes {
  return Object.fromEntries(
    rows
      .filter((row) => isNamed(row) && row.note.trim() !== "")
      .map((row) => [row.name.trim(), row.note.trim()]),
  );
}

export type HeaderValues = Record<string, string | string[]>;

export function headerRowsOf(
  on: HeaderValues = {},
  off: HeaderValues = {},
  notes: Notes = {},
): Row[] {
  const read = (headers: HeaderValues, isOn: boolean) =>
    Object.entries(headers).flatMap(([name, values]) =>
      [values].flat().map((value, index) =>
        newRow({
          name,
          value,
          on: isOn,
          note: index === 0 ? (notes[name] ?? "") : "",
        }),
      ),
    );
  return [...read(on, true), ...read(off, false)];
}

export function headersOf(rows: readonly Row[], on = true): HeaderValues {
  const headers: HeaderValues = {};
  for (const row of rows) {
    if (row.on !== on || !isNamed(row)) continue;
    const name = row.name.trim();
    const known = headers[name];
    headers[name] =
      known === undefined ? row.value : [...[known].flat(), row.value];
  }
  return headers;
}

export function toBulk(rows: readonly Row[]): string {
  return rows
    .filter((row) => !isBlank(row))
    .map((row) => `${row.on ? "" : "//"}${row.name}:${row.value}`)
    .join("\n");
}

export function fromBulk(text: string, before: readonly Row[]): Row[] {
  const unused = [...before];
  return text.split("\n").flatMap((line) => {
    const trimmed = line.trim();
    if (trimmed === "") return [];
    const on = !trimmed.startsWith("//");
    const pair = on ? trimmed : trimmed.slice(2).trim();
    const [, name = "", value = ""] = /^([^:]*):?(.*)$/s.exec(pair) ?? [];
    const at = unused.findIndex((row) => row.name === name.trim());
    const [known] = at < 0 ? [] : unused.splice(at, 1);
    return [
      { ...(known ?? newRow()), on, name: name.trim(), value: value.trim() },
    ];
  });
}

export function splitUrl(url: string): { path: string; query: Row[] } {
  const [before = "", search = ""] = url.split(/\?(.*)/s);
  const path = before.replace(/^(?:https?|wss?):\/\/[^/]*/i, "") || "/";
  const query = [...new URLSearchParams(search.replace(/#.*$/s, ""))].map(
    ([name, value]) => newRow({ name, value }),
  );
  return { path, query };
}
