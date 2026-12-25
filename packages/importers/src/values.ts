export type JsonObject = Record<string, unknown>;

export function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export const objectOf = (value: unknown): JsonObject =>
  isObject(value) ? value : {};

export const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

export const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";
