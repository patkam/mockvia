import { plainSegment } from "@mockvia/proxy";
import type { MockFile } from "@mockvia/schema";

type MockUrl = MockFile["url"];

const wholeParam = /^\{([^{}]+)\}$/;
const anyParam = /\{[^{}]+\}/;

export function paramName(name: string, taken: readonly string[]): string {
  const clean = name.replace(/\W/g, "_").replace(/^(?=\d)/, "_") || "param";
  let free = clean;
  for (let count = 2; taken.includes(free); count += 1) {
    free = `${clean}${count}`;
  }
  return free;
}

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function mockUrlOf(path: string): MockUrl {
  const segments = path.split("/");
  if (segments.some((item) => anyParam.test(item) && !wholeParam.test(item))) {
    const pattern = path
      .split(/(\{[^{}]+\})/)
      .map((part) => (anyParam.test(part) ? "[^/]+" : escapeRegex(part)))
      .join("");
    return { regex: `^${pattern}$` };
  }
  const taken: string[] = [];
  return segments
    .map((segment) => {
      const name = wholeParam.exec(segment)?.[1];
      if (name === undefined) return plainSegment(segment);
      const free = paramName(name, taken);
      taken.push(free);
      return `:${free}`;
    })
    .join("/");
}

export function endpointKey({
  method,
  url,
}: Pick<MockFile, "method" | "url">): string {
  const text =
    typeof url === "string"
      ? url
          .split("/")
          .map((segment) => (segment.startsWith(":") ? ":" : segment))
          .join("/")
      : `regex ${url.regex} ${url.ignoreCase ?? false}`;
  return `${method} ${text}`;
}

export function basePathOf(address: string): string {
  const path = URL.canParse(address, "http://localhost")
    ? new URL(address, "http://localhost").pathname
    : "";
  return path.replace(/\/+$/, "");
}
