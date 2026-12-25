import type { MockResponse } from "@mockvia/schema";

export type MockBody =
  | { type: "none" }
  | { type: "text" }
  | { type: "json"; value: unknown; isText: boolean };

const wholeSlot = /^\{\{[^{}]*\}\}$/;

function contentTypeOf({ headers = {} }: MockResponse): string | undefined {
  return Object.entries(headers)
    .find(([name]) => name.toLowerCase() === "content-type")?.[1]
    .toString();
}

export function mockBody(response: MockResponse): MockBody {
  const { body } = response;
  if (body === undefined) return { type: "none" };
  if (typeof body !== "string" || wholeSlot.test(body)) {
    return { type: "json", value: body, isText: false };
  }
  if (!/[/+]json\b/i.test(contentTypeOf(response) ?? "")) {
    return { type: "text" };
  }
  try {
    return { type: "json", value: JSON.parse(body), isText: true };
  } catch {
    return { type: "text" };
  }
}
