import { dirname, join, relative, resolve, sep } from "node:path";
import {
  type Diagnostic,
  MockviaError,
  type ProjectFile,
} from "@mockvia/schema";
import {
  type LoadedProject,
  loadProject,
  loadResourceFile,
  projectFileName,
  resourcesFolderName,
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

export type Rest<Values extends unknown[]> = Values extends [
  unknown,
  ...infer Others,
]
  ? Others
  : never;
export type InTurn = (reload: () => Promise<void>) => Promise<void>;

const settleMs = 100;
const watched = new Set([
  projectFileName,
  routesFolderName,
  stateFolderName,
  resourcesFolderName,
]);

export interface ProjectSource {
  path: string;
  folder: string;
  load(): Promise<LoadedProject>;
  isWatched(path: string): boolean;
}

export function folderSource(folder: string): ProjectSource {
  return {
    path: folder,
    folder,
    load: () => loadProject(folder),
    isWatched: (path) =>
      watched.has(relative(folder, path).split(sep)[0] as string),
  };
}

export function resourceSource(resource: string): ProjectSource {
  const path = resolve(resource);
  return {
    path,
    folder: dirname(path),
    load: () => loadResourceFile(path),
    isWatched: (changed) => resolve(changed) === path,
  };
}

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

export async function watchSource(
  { path: place, folder, load, isWatched }: ProjectSource,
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
      const loaded = await load();
      if (!closed) onLoad(loaded);
    } catch (error) {
      if (!closed) onFail(toDiagnostics(error, place));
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
    ignored: (path) =>
      path.endsWith(".tmp") ||
      (relative(folder, path) !== "" && !isWatched(path)),
  });
  watcher.on("all", schedule);
  watcher.on("error", (error) => onFail(toDiagnostics(error, place)));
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

export function watchFolder(
  folder: string,
  ...rest: Rest<Parameters<typeof watchSource>>
): Promise<ProjectWatcher> {
  return watchSource(folderSource(folder), ...rest);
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
  source: ProjectSource,
  engine: MockEngine,
  {
    withSettings,
    onReload,
  }: {
    withSettings: (loaded: LoadedProject) => LoadedProject;
    onReload: (event: ReloadEvent) => void;
  },
): Promise<ProjectWatcher> {
  return watchSource(
    source,
    (loaded) =>
      onReload({
        type: "reloaded",
        warnings: takeProject(source.folder, engine, withSettings(loaded)),
      }),
    (errors) => onReload({ type: "failed", errors }),
  );
}
