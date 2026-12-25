import { Chip, type Tone } from "./chip.js";

const tones: Readonly<Record<string, Tone>> = {
  2: "passed",
  3: "accent",
  4: "warning",
  5: "failed",
};

export function StatusChip({ status }: { status: number | string }) {
  return (
    <Chip tone={tones[String(status)[0] ?? ""] ?? "neutral"}>{status}</Chip>
  );
}
