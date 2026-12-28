import type { Diagnostic, ProjectFile } from "@mockvia/schema";
import {
  type LoadedProject,
  loadProject,
} from "@mockvia/schema/project-folder";
import { MockEngine } from "./engine.js";
import {
  type MockServer,
  type MockServerOptions,
  startServer,
} from "./server.js";
import {
  type ReloadEvent,
  takeProject,
  toDiagnostics,
  watchProject,
} from "./watch.js";

export type ProjectSettings = Partial<
  Pick<ProjectFile, "port" | "controlPort" | "cors">
>;

export interface ProjectServer extends MockServer {
  engine: MockEngine;
  warnings: Diagnostic[];
  reload(): Promise<Diagnostic[]>;
}

export interface ProjectServerOptions extends MockServerOptions {
  settings?: ProjectSettings;
  isWatched?: boolean;
  onReload?: (event: ReloadEvent) => void;
}

export async function startProject(
  folder: string,
  {
    settings,
    isWatched = true,
    onReload = () => {},
    ...listening
  }: ProjectServerOptions = {},
): Promise<ProjectServer> {
  const withSettings = (loaded: LoadedProject): LoadedProject => ({
    ...loaded,
    project: { ...loaded.project, ...settings },
  });
  const loaded = withSettings(await loadProject(folder));
  const engine = new MockEngine(loaded);
  const server = await startServer(engine, undefined, listening);
  const watcher = isWatched
    ? await watchProject(folder, engine, { withSettings, onReload })
    : undefined;
  return {
    ...server,
    engine,
    warnings: loaded.warnings,
    async reload() {
      try {
        const loaded = withSettings(await loadProject(folder));
        const warnings = takeProject(folder, engine, loaded);
        onReload({ type: "reloaded", warnings });
        return warnings;
      } catch (error) {
        onReload({ type: "failed", errors: toDiagnostics(error, folder) });
        throw error;
      }
    },
    async close() {
      await watcher?.close();
      await server.close();
    },
  };
}
