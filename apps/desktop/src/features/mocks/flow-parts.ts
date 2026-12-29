import type { MockCoverage, Reply } from "@mockvia/engine";
import type { MatcherDraft, MockDraft } from "../../model/draft.js";
import { conditionsOfMatcher } from "../../model/draft.js";
import type { Selection } from "./drafts.js";

export type TryState = "matched" | "missed" | "untried";

export type WireSource = number | "default" | "connect";

export interface FlowProps {
  draft: MockDraft;
  reply: Reply | undefined;
  selection: Selection | undefined;
  coverage: MockCoverage | undefined;
  onSelect(selection: Selection): void;
  onWire(from: WireSource, response: number | undefined): void;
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

export const isDefaultChosen = (
  reply: Reply | undefined,
  source: "default" | "connect" = "default",
) =>
  reply?.match.outcome === "default" &&
  (reply.match.websocket === "connect") === (source === "connect");

export function isResponseUsed(draft: MockDraft, key: number): boolean {
  return (
    draft.fallback === key ||
    draft.websocket?.connect === key ||
    draft.matchers.some(({ response }) => response === key)
  );
}

export function timesUsed(
  coverage: MockCoverage | undefined,
  matcher: string | null,
  response: string | undefined,
  isConnect = false,
): number | undefined {
  return coverage?.wires.find(
    (wire) =>
      wire.matcher === matcher &&
      wire.response === response &&
      (matcher !== null || (wire.when === "connect") === isConnect),
  )?.count;
}

const defaultEnd = {
  source: "default",
  title: "default",
  wired: "defaultHelp",
  unwired: "noDefault",
} as const;
const messageEnd = {
  source: "default",
  title: "default",
  wired: "messageHelp",
  unwired: "noMessage",
} as const;
const connectEnd = {
  source: "connect",
  title: "connect",
  wired: "connectHelp",
  unwired: "noConnect",
} as const;

export const endsOf = ({ websocket, fallback }: MockDraft) =>
  websocket
    ? [
        { ...connectEnd, response: websocket.connect },
        { ...messageEnd, response: fallback },
      ]
    : [{ ...defaultEnd, response: fallback }];

export type MatcherWarning = "noConditions" | "noWire";

export function warningOf(matcher: MatcherDraft): MatcherWarning | undefined {
  if (matcher.response === undefined) return "noWire";
  return conditionsOfMatcher(matcher).length === 0 ? "noConditions" : undefined;
}
