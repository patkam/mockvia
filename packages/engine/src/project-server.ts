import type { Diagnostic, ProjectFile } from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { MockEngine } from "./engine.js";
import { keepResources } from "./keep-resources.js";
import {
  type MockServer,
  type MockServerOptions,
  startServer,
} from "./server.js";
import {
  folderSource,
  type ReloadEvent,
  resourceSource,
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
  place: string | { resource: string },
  {
    settings,
    isWatched = true,
    onReload = () => {},
    ...listening
  }: ProjectServerOptions = {},
): Promise<ProjectServer> {
  const source =
    typeof place === "string"
      ? folderSource(place)
      : resourceSource(place.resource);
  const withSettings = (loaded: LoadedProject): LoadedProject => ({
    ...loaded,
    resources: isWatched
      ? loaded.resources
      : loaded.resources.map((resource) => ({ ...resource, persist: false })),
    project: { ...loaded.project, ...settings },
  });
  const loaded = withSettings(await source.load());
  const engine = new MockEngine(loaded);
  const keeper = keepResources(engine, (errors) =>
    onReload({ type: "failed", errors }),
  );
  const server = await startServer(engine, undefined, listening);
  const watcher = isWatched
    ? await watchProject(source, engine, {
        withSettings,
        onReload,
        inTurn: keeper.inTurn,
      })
    : undefined;
  return {
    ...server,
    engine,
    warnings: loaded.warnings,
    async reload() {
      try {
        const warnings = await keeper.inTurn(async () =>
          takeProject(source.folder, engine, withSettings(await source.load())),
        );
        onReload({ type: "reloaded", warnings });
        return warnings;
      } catch (error) {
        onReload({ type: "failed", errors: toDiagnostics(error, source.path) });
        throw error;
      }
    },
    async close() {
      await watcher?.close();
      await server.close();
      await keeper.close();
    },
  };
}
