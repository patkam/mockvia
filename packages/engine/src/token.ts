import { createHash, timingSafeEqual } from "node:crypto";

export const mockTokenHeader = "x-mockvia-token";

const digest = (text: string) => createHash("sha256").update(text).digest();

export function sameToken(
  expected: string,
  given: string | undefined,
): boolean {
  return (
    given !== undefined && timingSafeEqual(digest(expected), digest(given))
  );
}
