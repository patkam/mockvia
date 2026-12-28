import { didYouMean } from "@mockvia/schema";
import { EngineError } from "./engine-error.js";

function listed(ids: readonly string[]): string {
  return ids.length > 0 ? `ที่มีคือ ${ids.join(", ")}` : "ตอนนี้ยังไม่มีเลย";
}

export function notFound(
  code:
    | "MOCK_NOT_FOUND"
    | "RESPONSE_NOT_FOUND"
    | "PRESET_NOT_FOUND"
    | "STATE_NOT_FOUND"
    | "CONNECTION_NOT_FOUND",
  subject: string,
  name: string,
  known: readonly string[],
): EngineError {
  return new EngineError(
    code,
    `ไม่มี ${subject} "${name}" ${listed(known)}${didYouMean(name, known)}`,
  );
}
