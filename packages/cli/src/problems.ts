import type { Diagnostic } from "@mockvia/schema";

export function placeOf({ file, line, message }: Diagnostic): string {
  const place = [file, line].filter(Boolean).join(":");
  return place === "" ? message : `${place} ${message}`;
}
