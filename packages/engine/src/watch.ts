import { join, relative, sep } from "node:path";
import { type Diagnostic, MockviaError } from "@mockvia/schema";
import {
  loadProject,
  projectFileName,
  routesFolderName,
  stateFolderName,
} from "@mockvia/schema/project-folder";
import { watch } from "chokidar";
import type { MockEngine } from "./engine.js";

export type ReloadEvent =
  | { type: "reloaded"; warnings: Diagnostic[] }
  | { type: "failed"; errors: Diagnostic[] };

export interface ProjectWatcher {
  close(): Promise<void>;
}

const settleMs = 100;
const watched = new Set([projectFileName, routesFolderName, stateFolderName]);

function toDiagnostics(error: unknown, folder: string): Diagnostic[] {
  if (error instanceof MockviaError) return [...error.diagnostics];
  return [
    { file: folder, message: `อ่าน project ไม่ได้: ${(error as Error).message}` },
  ];
}

function portChanged(folder: string): Diagnostic {
  return {
    file: join(folder, projectFileName),
    message: "port เปลี่ยนแล้ว ให้หยุดและเริ่ม mock server ใหม่เพื่อใช้ port นี้",
  };
}

export async function watchProject(
  folder: string,
  engine: MockEngine,
  onReload: (event: ReloadEvent) => void = () => {},
): Promise<ProjectWatcher> {
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve();
  let closed = false;

  const reload = async (): Promise<void> => {
    if (closed) return;
    try {
      const loaded = await loadProject(folder);
      if (closed) return;
      const { port } = engine.project;
      engine.load(loaded);
      const warnings =
        loaded.project.port === port
          ? loaded.warnings
          : [...loaded.warnings, portChanged(folder)];
      onReload({ type: "reloaded", warnings });
    } catch (error) {
      if (!closed) {
        onReload({ type: "failed", errors: toDiagnostics(error, folder) });
      }
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      running = running.then(reload);
    }, settleMs);
  };

  const watcher = watch(folder, {
    depth: 1,
    ignoreInitial: true,
    ignored: (path) => {
      const [top = ""] = relative(folder, path).split(sep);
      return (top !== "" && !watched.has(top)) || path.endsWith(".tmp");
    },
  });
  watcher.on("all", schedule);
  watcher.on("error", (error) => {
    onReload({ type: "failed", errors: toDiagnostics(error, folder) });
  });
  await new Promise<void>((resolve) => watcher.once("ready", resolve));

  return {
    async close() {
      closed = true;
      clearTimeout(timer);
      await watcher.close();
      await running;
    },
  };
}
