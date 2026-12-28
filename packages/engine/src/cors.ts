import type { ProjectFile } from "@mockvia/schema";

export function allowsOrigin(
  { cors = true }: ProjectFile,
  origin: string | undefined,
): origin is string {
  if (origin === undefined) return false;
  return typeof cors === "boolean" ? cors : cors.includes(origin);
}
