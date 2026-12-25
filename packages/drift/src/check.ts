import type { MockResponse } from "@mockvia/schema";
import { type Change, isDrift } from "./compare.js";

export type Against = "openapi" | "live";
export type CheckResult = "same" | "changed" | "unchecked";

export interface Finding {
  result: CheckResult;
  changes: Change[];
  reason?: string;
}

export const bodylessStatuses: ReadonlySet<number> = new Set([204, 205, 304]);

export const unchecked = (reason: string): Finding => ({
  result: "unchecked",
  changes: [],
  reason,
});

export const stale = (reason: string): Finding => ({
  result: "changed",
  changes: [],
  reason,
});

export const found = (changes: Change[]): Finding => ({
  result: changes.some(isDrift) ? "changed" : "same",
  changes,
});

export function faultFinding({ fault }: MockResponse): Finding | undefined {
  return fault && unchecked("response นี้จำลองปัญหาเครือข่าย จึงไม่มี body ให้เทียบ");
}
