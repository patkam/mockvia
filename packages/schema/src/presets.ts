import type { MockFile } from "./mock-file.js";
import type { ProjectFile } from "./project-file.js";

export type Presets = NonNullable<ProjectFile["presets"]>;

export function withPresets(
  project: ProjectFile,
  presets: Presets,
): ProjectFile {
  const { presets: _presets, ...rest } = project;
  return Object.keys(presets).length > 0 ? { ...rest, presets } : rest;
}

export function presetsFor(
  presets: Presets,
  mocks: readonly MockFile[],
): { presets: Presets; changed: string[] } {
  const byId = new Map(mocks.map((mock) => [mock.id, mock]));
  const changed: string[] = [];
  const next = Object.fromEntries(
    Object.entries(presets).map(([name, overrides]) => {
      const all = Object.entries(overrides);
      const kept = all.filter(([id, response]) =>
        Object.hasOwn(byId.get(id)?.responses ?? {}, response),
      );
      if (kept.length < all.length) changed.push(name);
      return [name, Object.fromEntries(kept)];
    }),
  );
  return { presets: next, changed };
}

export function presetsAfter(
  presets: Presets,
  previousId: string,
  mock: MockFile | undefined,
): { presets: Presets; changed: string[] } {
  const changed: string[] = [];
  const next = Object.fromEntries(
    Object.entries(presets).map(([name, overrides]) => {
      const response = overrides[previousId];
      if (response === undefined) return [name, overrides];
      const kept = mock && Object.hasOwn(mock.responses, response);
      if (!kept) changed.push(name);
      const targets = Object.entries(overrides).flatMap(([id, target]) => {
        if (id !== previousId) return [[id, target]];
        return kept ? [[mock.id, target]] : [];
      });
      return [name, Object.fromEntries(targets)];
    }),
  );
  return { presets: next, changed };
}
