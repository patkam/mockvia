import { HostError } from "@mockvia/protocol";
import { withPresets } from "@mockvia/schema";
import {
  type LoadedProject,
  saveProject,
} from "@mockvia/schema/project-folder";

export interface PresetEdit {
  name: string;
  previousName: string | null;
  overrides: Record<string, string>;
}

export async function editPreset(
  { folder, project }: LoadedProject,
  { name, previousName, overrides }: PresetEdit,
): Promise<void> {
  const presets = project.presets ?? {};
  if (name !== previousName && Object.hasOwn(presets, name)) {
    throw new HostError("refused", `มี preset "${name}" แล้ว ใช้ชื่ออื่น`);
  }
  const next =
    previousName === null
      ? { ...presets, [name]: overrides }
      : Object.fromEntries(
          Object.entries(presets).map(([key, value]) =>
            key === previousName ? [name, overrides] : [key, value],
          ),
        );
  await saveProject(folder, withPresets(project, next));
}

export async function removePreset(
  { folder, project }: LoadedProject,
  name: string,
): Promise<void> {
  const { [name]: _removed, ...presets } = project.presets ?? {};
  await saveProject(folder, withPresets(project, presets));
}
