import { languages } from "@mockvia/messages";
import { nonEmptyString } from "@mockvia/schema";
import { z } from "zod";

export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

const savedStateSchema = z.object({
  language: z.enum(languages).optional(),
  theme: z.enum(themes).optional(),
  projects: z.array(z.object({ path: nonEmptyString, name: nonEmptyString })),
  current: nonEmptyString.optional(),
});

export type SavedState = z.infer<typeof savedStateSchema>;
export type SavedProject = SavedState["projects"][number];

export function readSavedState(value: unknown): SavedState {
  const parsed = savedStateSchema.safeParse(value);
  return parsed.success ? parsed.data : { projects: [] };
}

export function withProject(
  state: SavedState,
  project: SavedProject,
): SavedState {
  const others = state.projects.filter(({ path }) => path !== project.path);
  return { ...state, projects: [project, ...others], current: project.path };
}

export function withName(
  state: SavedState,
  { path, name }: SavedProject,
): SavedState {
  const renamed = state.projects.some(
    (project) => project.path === path && project.name !== name,
  );
  if (!renamed) return state;
  const projects = state.projects.map((project) =>
    project.path === path ? { path, name } : project,
  );
  return { ...state, projects };
}

export function withoutProject(state: SavedState, path: string): SavedState {
  const { current, ...rest } = state;
  const projects = state.projects.filter((project) => project.path !== path);
  return {
    ...rest,
    projects,
    ...(current === undefined || current === path ? {} : { current }),
  };
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

export function parentOf(path: string): string {
  return path.replace(/[\\/]+$/, "").replace(/[^\\/]+$/, "");
}
