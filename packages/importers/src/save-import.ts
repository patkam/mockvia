import {
  freeId,
  type MockFile,
  presetsAfter,
  withPresets,
} from "@mockvia/schema";
import {
  type LoadedProject,
  saveMock,
  saveProject,
} from "@mockvia/schema/project-folder";
import { endpointKey } from "./url.js";

export interface SavedImport {
  added: string[];
  replaced: string[];
  changedPresets: string[];
}

export async function saveImported(
  { folder, project, mocks }: LoadedProject,
  imported: readonly MockFile[],
): Promise<SavedImport> {
  const current = new Map(mocks.map((mock) => [endpointKey(mock), mock]));
  const takenIds = mocks.map(({ id }) => id);
  const saved: SavedImport = { added: [], replaced: [], changedPresets: [] };
  let presets = project.presets ?? {};
  for (const mock of imported) {
    const old = current.get(endpointKey(mock));
    const id = old?.id ?? freeId(mock.id, takenIds);
    const next = { ...mock, id };
    await saveMock(folder, next, old?.id);
    if (!old) {
      takenIds.push(id);
      saved.added.push(id);
      continue;
    }
    saved.replaced.push(id);
    const after = presetsAfter(presets, id, next);
    presets = after.presets;
    saved.changedPresets.push(...after.changed);
  }
  if (saved.changedPresets.length > 0) {
    await saveProject(folder, withPresets(project, presets));
  }
  return { ...saved, changedPresets: [...new Set(saved.changedPresets)] };
}
