import { decode, type HeaderValues } from "./request.js";
import { mockTokenHeader } from "./token.js";

const sessionHeader = "x-mockvia-session";
const sessionCookie = /^\s*mockvia_session=/;

function textOf(headers: HeaderValues, wanted: string, joint: string): string {
  return Object.entries(headers)
    .filter(([name]) => name.toLowerCase() === wanted)
    .flatMap(([, value]) => value ?? [])
    .join(joint);
}

export function sessionIn(headers: HeaderValues = {}): string | undefined {
  const named = textOf(headers, sessionHeader, ", ").trim();
  if (named !== "") return named;
  const cookie = textOf(headers, "cookie", ";")
    .split(";")
    .find((part) => sessionCookie.test(part));
  return decode(cookie?.replace(sessionCookie, "").trim() ?? "") || undefined;
}

export function withoutOwnHeaders(
  headers: readonly [string, string][],
): [string, string][] {
  return headers.flatMap(([name, value]): [string, string][] => {
    const key = name.toLowerCase();
    if (key === sessionHeader || key === mockTokenHeader) return [];
    const parts = value.split(";");
    const kept = parts.filter((part) => !sessionCookie.test(part));
    if (key !== "cookie" || kept.length === parts.length) {
      return [[name, value]];
    }
    return kept.length === 0 ? [] : [[name, kept.join(";").trim()]];
  });
}
