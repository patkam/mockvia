import { parseTemplate, templateProblem } from "./template.js";

export const mostRepeats = 10_000;
const countKey = "$repeat";
const itemKey = "item";

export interface Repeat {
  $repeat: number | string;
  item: unknown;
}

export interface RepeatProblem {
  path: PropertyKey[];
  message: string;
}

export function isRepeat(value: unknown): value is Repeat {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.hasOwn(value, countKey)
  );
}

export function hasRepeat(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === "object" &&
    (isRepeat(value) || Object.values(value).some(hasRepeat))
  );
}

function isCount(count: unknown): boolean {
  if (typeof count === "number") {
    return Number.isInteger(count) && count >= 0 && count <= mostRepeats;
  }
  if (typeof count !== "string") return false;
  if (templateProblem(count)) return true;
  const parts = parseTemplate(count);
  return parts.length === 1 && typeof parts[0] === "object";
}

function problemsOf(value: object, path: PropertyKey[]): RepeatProblem[] {
  if (!isRepeat(value)) return [];
  const problems: RepeatProblem[] = [];
  const isAlone = Object.keys(value).every((key) =>
    [countKey, itemKey].includes(key),
  );
  if (!Object.hasOwn(value, itemKey) || !isAlone) {
    const message =
      "$repeat ต้องคู่กับ item อย่างเดียว เช่น { $repeat: 20, item: { ... } }";
    problems.push({ path, message });
  }
  if (!isCount(value.$repeat)) {
    const message = `$repeat ต้องเป็นจำนวนเต็ม 0 ถึง ${mostRepeats} หรือ template เดียว เช่น {{query.limit | 20}}`;
    problems.push({ path: [...path, countKey], message });
  }
  return problems;
}

export function repeatProblems(
  value: unknown,
  path: PropertyKey[] = [],
): RepeatProblem[] {
  if (value === null || typeof value !== "object") return [];
  return [
    ...problemsOf(value, path),
    ...Object.entries(value).flatMap(([key, item]) =>
      repeatProblems(item, [...path, Array.isArray(value) ? Number(key) : key]),
    ),
  ];
}
