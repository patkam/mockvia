import type { Diagnostic } from "@mockvia/schema";
import { saveResource } from "@mockvia/schema/project-folder";
import type { MockEngine } from "./engine.js";

export interface ResourceKeeper {
  close(): Promise<void>;
}

const settleMs = 100;

export function keepResources(
  engine: MockEngine,
  onFail: (problems: Diagnostic[]) => void,
): ResourceKeeper {
  const changed = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  let writing: Promise<void> = Promise.resolve();

  const save = async (name: string): Promise<void> => {
    const file = engine.loaded.resources.find((one) => one.name === name)?.file;
    if (file === undefined) return;
    const resource = engine.shared.resourceOf(name);
    if (!resource.isKept) return;
    const { data } = resource;
    resource.startFrom(data);
    try {
      await saveResource({ file, seed: data });
    } catch (error) {
      const message = `เขียนข้อมูลของ resource "${name}" กลับลงไฟล์ไม่ได้: ${(error as Error).message}`;
      onFail([{ file, message }]);
    }
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    const names = [...changed];
    changed.clear();
    writing = writing.then(async () => {
      for (const name of names) await save(name);
    });
    return writing;
  };
  const stop = engine.onResourceChange((name) => {
    changed.add(name);
    timer ??= setTimeout(flush, settleMs);
  });

  return {
    close() {
      stop();
      return flush();
    },
  };
}
