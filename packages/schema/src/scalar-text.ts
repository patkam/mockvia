export function scalarText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  return value === null ||
    typeof value === "number" ||
    typeof value === "boolean"
    ? String(value)
    : undefined;
}
