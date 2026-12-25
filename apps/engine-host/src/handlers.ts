import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { matchUrl } from "@mockvia/engine";
import {
  HostError,
  type MethodHandlers,
  type OpenedProject,
} from "@mockvia/protocol";
import type { StateItem } from "@mockvia/schema";
import {
  projectFileName,
  routesFolderName,
  saveProject,
} from "@mockvia/schema/project-folder";
import {
  createStore,
  editMock,
  editPreset,
  editProject,
  editSeed,
  removeMock,
  removePreset,
  removeStore,
} from "./edits.js";
import { ProjectSession, type Send } from "./project-session.js";
import type { Host } from "./server.js";

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

export function createHandlers(version: string, send: Send): Host {
  const sessions = new Map<string, Promise<ProjectSession>>();

  const sessionOf = (path: string): Promise<ProjectSession> => {
    const current = sessions.get(path);
    if (current) return current;
    const opening = ProjectSession.open(path, send);
    sessions.set(path, opening);
    opening.catch(() => sessions.delete(path));
    return opening;
  };

  const close = async (path: string) => {
    const session = sessions.get(path);
    sessions.delete(path);
    await (await session)?.close();
  };

  const read = async (path: string): Promise<OpenedProject> => {
    if (!(await exists(join(path, projectFileName)))) {
      await close(path);
      const state = (await exists(path)) ? "noConfig" : "missing";
      return { path, state, problems: [] };
    }
    return (await sessionOf(path)).describe();
  };

  const engineOf = async (path: string) => {
    const session = await sessionOf(path);
    return { session, engine: session.content.engine };
  };

  const handlers: MethodHandlers = {
    "engine.info": async () => ({ version }),
    "project.create": async ({ location, name, port }) => {
      const path = join(location, name);
      if (await exists(join(path, projectFileName))) {
        throw new HostError(
          "refused",
          `มี project อยู่แล้วที่ ${path} ใช้ชื่ออื่น หรือเปิด project นั้น`,
        );
      }
      await mkdir(join(path, routesFolderName), { recursive: true });
      await saveProject(path, { name, port });
      return read(path);
    },
    "project.read": ({ path }) => read(path),
    "project.close": async ({ path }) => {
      await close(path);
      return null;
    },
    "project.update": async ({ path, changes }) => {
      const session = await sessionOf(path);
      await session.change((loaded) => editProject(loaded, changes));
      return null;
    },
    "server.start": async ({ path }) => {
      await (await sessionOf(path)).start();
      return null;
    },
    "server.stop": async ({ path }) => {
      await (await sessionOf(path)).stop();
      return null;
    },
    "mock.save": async ({ path, mock, base }) =>
      (await sessionOf(path)).change((loaded) =>
        editMock(loaded, { mock, base }),
      ),
    "mock.delete": async ({ path, id }) =>
      (await sessionOf(path)).change((loaded) => removeMock(loaded, id)),
    "mock.test": async ({ path, ...test }) =>
      (await sessionOf(path)).test(test),
    "url.try": async ({ url, sample }) => {
      const params = matchUrl(url, sample);
      return { matched: params !== undefined, params: { ...params } };
    },
    "override.set": async ({ path, mock, response }) => {
      const { session, engine } = await engineOf(path);
      if (response === null) engine.clearOverride(mock);
      else engine.setOverride(mock, response);
      session.changed();
      return null;
    },
    "override.reset": async ({ path }) => {
      const { session, engine } = await engineOf(path);
      engine.resetOverrides();
      session.changed();
      return null;
    },
    "preset.save": async ({ path, ...preset }) => {
      const { session, engine } = await engineOf(path);
      const active = engine.activePreset?.name;
      await session.change((loaded) => editPreset(loaded, preset));
      if (active !== undefined && active === preset.previousName) {
        engine.applyPreset(preset.name);
        session.changed();
      }
      return null;
    },
    "preset.delete": async ({ path, name }) => {
      await (await sessionOf(path)).change((loaded) =>
        removePreset(loaded, name),
      );
      return null;
    },
    "preset.apply": async ({ path, name }) => {
      const { session, engine } = await engineOf(path);
      engine.applyPreset(name);
      session.changed();
      return null;
    },
    "log.read": async ({ path }) => [
      ...(await engineOf(path)).engine.log.entries,
    ],
    "log.clear": async ({ path }) => {
      (await engineOf(path)).engine.log.clear();
      return null;
    },
    "log.export": async ({ path, to }) => {
      const har = (await engineOf(path)).engine.log.toHar();
      await writeFile(to, `${JSON.stringify(har, undefined, 2)}\n`);
      return null;
    },
    "state.read": async ({ path, name }) =>
      (await engineOf(path)).engine.readState(name),
    "state.write": async ({ path, name, items }) => {
      const { session, engine } = await engineOf(path);
      engine.writeState(name, items as unknown as StateItem[]);
      session.stateChanged();
      return null;
    },
    "state.reset": async ({ path, name }) => {
      const { session, engine } = await engineOf(path);
      engine.resetState(name);
      session.stateChanged();
      return null;
    },
    "store.create": async ({ path, name }) => {
      await (await sessionOf(path)).change((loaded) =>
        createStore(loaded, name),
      );
      return null;
    },
    "store.saveSeed": async ({ path, name, seed }) => {
      await (await sessionOf(path)).change((loaded) =>
        editSeed(loaded, name, seed),
      );
      return null;
    },
    "store.delete": async ({ path, name }) => {
      await (await sessionOf(path)).change((loaded) =>
        removeStore(loaded, name),
      );
      return null;
    },
  };

  return {
    handlers,
    close: async () => {
      await Promise.all([...sessions.keys()].map(close));
    },
  };
}
