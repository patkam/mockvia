import type { MethodResults } from "@mockvia/protocol";
import { useProjectQuery } from "../../app/engine.js";
import { useLanguage } from "../../app/language.js";
import { useProject } from "../../app/project.js";

export type Drift = MethodResults["drift.read"][number];
export type Against = Drift["against"];

const none: Drift[] = [];

export function useDrifts(): Drift[] {
  const { path } = useProject();
  const { data = none } = useProjectQuery("drift.read", { path });
  return data;
}

export function useTimeText() {
  const format = new Intl.DateTimeFormat(useLanguage(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (time: string) => format.format(new Date(time));
}
