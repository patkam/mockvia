import { languages } from "@mockvia/messages";
import { defaultDriftHours, driftScheduleSchema } from "@mockvia/protocol";
import { nonEmptyString } from "@mockvia/schema";
import { z } from "zod";

export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

const autoCheckSchema = driftScheduleSchema.extend({ isOn: z.boolean() });

export type AutoCheck = z.infer<typeof autoCheckSchema>;

const projectSchema = z.object({
  path: nonEmptyString,
  name: nonEmptyString,
  autoCheck: autoCheckSchema.optional().catch(undefined),
});

const savedStateSchema = z.object({
  language: z.enum(languages).optional(),
  theme: z.enum(themes).optional(),
  projects: z.array(projectSchema),
  current: nonEmptyString.optional(),
});

export type SavedState = z.infer<typeof savedStateSchema>;
export type SavedProject = SavedState["projects"][number];

export const autoCheckOf = ({ autoCheck }: SavedProject): AutoCheck =>
  autoCheck ?? { isOn: true, everyHours: defaultDriftHours, live: false };

export function readSavedState(value: unknown): SavedState {
  const parsed = savedStateSchema.safeParse(value);
  return parsed.success ? parsed.data : { projects: [] };
}

export function withProject(
  state: SavedState,
  project: SavedProject,
): SavedState {
  const others = state.projects.filter(({ path }) => path !== project.path);
  const known = state.projects.find(({ path }) => path === project.path);
  return {
    ...state,
    projects: [{ ...known, ...project }, ...others],
    current: project.path,
  };
}

export function withAutoCheck(
  state: SavedState,
  path: string,
  changes: Partial<AutoCheck>,
): SavedState {
  const projects = state.projects.map((project) =>
    project.path === path
      ? { ...project, autoCheck: { ...autoCheckOf(project), ...changes } }
      : project,
  );
  return { ...state, projects };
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
    project.path === path ? { ...project, name } : project,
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
