import type { ReadyProject } from "@mockvia/protocol";
import { createContext, useContext } from "react";

export const ProjectContext = createContext<ReadyProject | undefined>(
  undefined,
);

export function useReadOnly(): boolean {
  return useProject().remote?.readOnly ?? false;
}

export function useProject(): ReadyProject {
  const project = useContext(ProjectContext);
  if (!project) throw new Error("no project");
  return project;
}
