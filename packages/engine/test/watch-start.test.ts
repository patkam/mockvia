import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type ProjectWatcher, watchSource } from "../src/watch.js";

let folder: string;
let watcher: ProjectWatcher | undefined;

const named = (name: string) => ({ project: { name } }) as LoadedProject;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-"));
});

afterEach(async () => {
  await watcher?.close();
  watcher = undefined;
  await rm(folder, { recursive: true, force: true });
});

async function watchWithoutEvents(load: () => Promise<LoadedProject>) {
  const onLoad = vi.fn();
  const onFail = vi.fn();
  const read = vi.fn(load);
  watcher = await watchSource(
    { path: folder, folder, load: read, isWatched: () => true },
    onLoad,
    onFail,
  );
  return { onLoad, onFail, read };
}

test("a change that the system did not report at the start is still used", async () => {
  let name = "before";
  const { onLoad } = await watchWithoutEvents(async () => named(name));
  name = "after";
  await vi.waitFor(() => expect(onLoad).toHaveBeenCalledWith(named("after")));
  expect(onLoad).toHaveBeenCalledTimes(1);
});

test("a file broken at the start without a report is told", async () => {
  let isBroken = false;
  const { onFail } = await watchWithoutEvents(async () => {
    if (isBroken) throw new Error("broken");
    return named("x");
  });
  isBroken = true;
  await vi.waitFor(() => expect(onFail).toHaveBeenCalledTimes(1));
});

test("nothing is reloaded when nothing changed at the start", async () => {
  const { onLoad, onFail, read } = await watchWithoutEvents(async () =>
    named("same"),
  );
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await watcher?.close();
  expect(onLoad).not.toHaveBeenCalled();
  expect(onFail).not.toHaveBeenCalled();
});
