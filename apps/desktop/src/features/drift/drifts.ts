import type { MethodResults } from "@mockvia/protocol";
import type { MockFile } from "@mockvia/schema";
import { useProjectQuery } from "../../app/engine.js";
import { useLanguage } from "../../app/language.js";
import { useProject } from "../../app/project.js";

export type Drift = MethodResults["drift.read"][number];
export type Against = Drift["against"];

export const sideOf = (
  against: Against,
  { graphql }: Pick<MockFile, "graphql">,
) => (graphql && against === "openapi" ? "graphql" : against);

const none: Drift[] = [];

export function useDrifts(): Drift[] {
  const { path } = useProject();
  const { data = none } = useProjectQuery("drift.read", { path });
  return data;
}

export function useOutdatedCount(path: string): number {
  const { data = none } = useProjectQuery("drift.read", { path });
  const outdated = data.filter(({ check }) => check.result === "changed");
  return new Set(outdated.map(({ mock }) => mock)).size;
}

export function useTimeText() {
  const format = new Intl.DateTimeFormat(useLanguage(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (time: string) => format.format(new Date(time));
}
