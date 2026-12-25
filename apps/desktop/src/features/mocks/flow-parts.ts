import type { MockCoverage, Reply } from "@mockvia/engine";
import type { MatcherDraft, MockDraft } from "../../model/draft.js";
import { summaryOf } from "../../model/draft.js";
import type { Selection } from "./drafts.js";

export type TryState = "matched" | "missed" | "untried";

export interface FlowProps {
  draft: MockDraft;
  reply: Reply | undefined;
  selection: Selection | undefined;
  coverage: MockCoverage | undefined;
  onSelect(selection: Selection): void;
  onWire(matcher: number | "default", response: number | undefined): void;
  onMove(from: number, to: number): void;
}

export function tryStateOf(
  reply: Reply | undefined,
  { id }: MatcherDraft,
): TryState {
  const tried = reply?.match.tried.find((matcher) => matcher.id === id);
  if (!tried) return "untried";
  return tried.matched ? "matched" : "missed";
}

export const isDefaultChosen = (reply: Reply | undefined) =>
  reply?.match.outcome === "default";

export function isResponseUsed(draft: MockDraft, key: number): boolean {
  return (
    draft.fallback === key ||
    draft.matchers.some(({ response }) => response === key)
  );
}

export function timesUsed(
  coverage: MockCoverage | undefined,
  matcher: string | null,
  response: string | undefined,
): number | undefined {
  return coverage?.wires.find(
    (wire) => wire.matcher === matcher && wire.response === response,
  )?.count;
}

export type MatcherWarning = "noConditions" | "noWire";

export function warningOf(matcher: MatcherDraft): MatcherWarning | undefined {
  if (matcher.response === undefined) return "noWire";
  return summaryOf(matcher).length === 0 && !matcher.exactQuery
    ? "noConditions"
    : undefined;
}
