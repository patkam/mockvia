import type { MockResponse } from "@mockvia/schema";

const longestLabel = 60;
const thai = /\p{Script=Thai}/u;

export function labelFrom(text: string): Pick<MockResponse, "label"> {
  const [line = ""] = text.trim().split(/\r?\n/);
  const label =
    line.length > longestLabel ? `${line.slice(0, longestLabel - 1)}…` : line;
  if (label === "") return {};
  return { label: thai.test(label) ? { th: label } : { en: label } };
}
