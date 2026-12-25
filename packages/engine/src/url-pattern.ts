import { compileRegex, type MockFile } from "@mockvia/schema";
import { decode, viewRequest } from "./request.js";

export type Params = Readonly<Record<string, string>>;

export interface UrlPattern {
  rank: readonly number[];
  match(path: string, segments: readonly string[]): Params | undefined;
}

const exact = 0;
const param = 1;
const wildcard = 2;
const regex = 3;

function segmentKind(segment: string): number {
  if (segment === "*") return wildcard;
  return segment.startsWith(":") ? param : exact;
}

function compilePath(url: string): UrlPattern {
  const parts = url
    .slice(1)
    .split("/")
    .map((segment) => ({ kind: segmentKind(segment), text: segment }))
    .map(({ kind, text }) => ({
      kind,
      text: kind === param ? text.slice(1) : decode(text),
    }));
  const kinds = parts.map(({ kind }) => kind);
  const open = kinds.at(-1) === wildcard;
  return {
    rank: [Math.max(...kinds), ...kinds],
    match(_path, segments) {
      if (
        open ? segments.length < parts.length : segments.length !== parts.length
      ) {
        return undefined;
      }
      const params: Record<string, string> = {};
      for (const [index, { kind, text }] of parts.entries()) {
        const segment = segments[index] as string;
        if (kind === exact && segment !== text) return undefined;
        if (kind === param) {
          if (segment === "") return undefined;
          params[text] = segment;
        }
      }
      return params;
    },
  };
}

export function compileUrl(url: MockFile["url"]): UrlPattern {
  if (typeof url === "string") return compilePath(url);
  const compiled = compileRegex(url);
  return {
    rank: [regex],
    match: (path) => (compiled.test(path) ? {} : undefined),
  };
}

export function matchUrl(
  url: MockFile["url"],
  sample: string,
): Params | undefined {
  const { path, segments } = viewRequest({ method: "GET", url: sample }, 0);
  return compileUrl(url).match(path, segments);
}

export function compareRank(
  left: readonly number[],
  right: readonly number[],
): number {
  for (const [index, kind] of left.entries()) {
    const difference = kind - (right[index] ?? kind);
    if (difference !== 0) return difference;
  }
  return 0;
}
