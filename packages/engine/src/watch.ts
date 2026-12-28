import { join, relative, sep } from "node:path";
import {
  type Diagnostic,
  MockviaError,
  type ProjectFile,
} from "@mockvia/schema";
import {
  type LoadedProject,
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

export type InTurn = (reload: () => Promise<void>) => Promise<void>;

const settleMs = 100;
const watched = new Set([projectFileName, routesFolderName, stateFolderName]);

export function toDiagnostics(error: unknown, folder: string): Diagnostic[] {
  if (error instanceof MockviaError) return [...error.diagnostics];
  return [
    { file: folder, message: `อ่าน project ไม่ได้: ${(error as Error).message}` },
  ];
}

function changedPorts(before: ProjectFile, after: ProjectFile): string[] {
  return (["port", "controlPort"] as const).filter(
    (name) => before[name] !== after[name],
  );
}

export async function watchFolder(
  folder: string,
  onLoad: (loaded: LoadedProject) => void,
  onFail: (errors: Diagnostic[]) => void,
  inTurn: InTurn = (reload) => reload(),
): Promise<ProjectWatcher> {
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve();
  let closed = false;

  const reload = async (): Promise<void> => {
    if (closed) return;
    try {
      const loaded = await loadProject(folder);
      if (!closed) onLoad(loaded);
    } catch (error) {
      if (!closed) onFail(toDiagnostics(error, folder));
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      running = running.then(() => inTurn(reload));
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
  watcher.on("error", (error) => onFail(toDiagnostics(error, folder)));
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

export function takeProject(
  folder: string,
  engine: MockEngine,
  loaded: LoadedProject,
): Diagnostic[] {
  const changed = changedPorts(engine.project, loaded.project);
  engine.load(loaded);
  return [
    ...loaded.warnings,
    ...changed.map((name) => ({
      file: join(folder, projectFileName),
      message: `${name} เปลี่ยนแล้ว ให้หยุดและเริ่ม mock server ใหม่เพื่อใช้ port นี้`,
    })),
  ];
}

export function watchProject(
  folder: string,
  engine: MockEngine,
  {
    withSettings,
    onReload,
  }: {
    withSettings: (loaded: LoadedProject) => LoadedProject;
    onReload: (event: ReloadEvent) => void;
  },
): Promise<ProjectWatcher> {
  return watchFolder(
    folder,
    (loaded) =>
      onReload({
        type: "reloaded",
        warnings: takeProject(folder, engine, withSettings(loaded)),
      }),
    (errors) => onReload({ type: "failed", errors }),
  );
}
