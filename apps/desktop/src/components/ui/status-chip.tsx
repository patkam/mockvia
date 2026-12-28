import { Chip, type Tone } from "./chip.js";

const tones: Readonly<Record<string, Tone>> = {
  2: "passed",
  3: "accent",
  4: "warning",
  5: "failed",
};

export function StatusChip({ status }: { status: number | string }) {
  const [, group = ""] = /^(\d)\d\d$/.exec(String(status)) ?? [];
  return <Chip tone={tones[group] ?? "neutral"}>{status}</Chip>;
}
