import type { Diagnostic } from "@mockvia/schema";
import { loadProject } from "@mockvia/schema/project-folder";
import { MockEngine } from "./engine.js";
import { type MockServer, startServer } from "./server.js";
import { type ReloadEvent, watchProject } from "./watch.js";

export interface ProjectServer extends MockServer {
  engine: MockEngine;
  warnings: Diagnostic[];
}

export interface ProjectServerOptions {
  port?: number;
  onReload?: (event: ReloadEvent) => void;
}

export async function startProject(
  folder: string,
  { port, onReload }: ProjectServerOptions = {},
): Promise<ProjectServer> {
  const loaded = await loadProject(folder);
  const engine = new MockEngine(loaded);
  const server = await startServer(engine, port);
  const watcher = await watchProject(folder, engine, onReload);
  return {
    ...server,
    engine,
    warnings: loaded.warnings,
    async close() {
      await watcher.close();
      await server.close();
    },
  };
}
