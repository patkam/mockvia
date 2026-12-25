import { anyItem, type FieldPath, type PathStep } from "@mockvia/schema";

function next(value: unknown, step: PathStep): unknown[] {
  if (Array.isArray(value)) {
    if (step === anyItem) return value;
    return typeof step === "number" && step < value.length ? [value[step]] : [];
  }
  return typeof step === "string" &&
    value !== null &&
    typeof value === "object" &&
    Object.hasOwn(value, step)
    ? [(value as Record<string, unknown>)[step]]
    : [];
}

export function valuesAt(value: unknown, path: FieldPath): unknown[] {
  return path.reduce<unknown[]>(
    (values, step) => values.flatMap((item) => next(item, step)),
    [value],
  );
}
