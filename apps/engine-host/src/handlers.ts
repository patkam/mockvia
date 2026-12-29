import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  checkProject,
  currentDrifts,
  proposeFix,
  readReport,
} from "@mockvia/drift";
import { editMock, editPreset, removeMock, removePreset } from "@mockvia/edits";
import { matchUrl } from "@mockvia/engine";
import { locationOf, readImport, saveImported } from "@mockvia/importers";
import { setupText } from "@mockvia/mcp/setup";
import { HostError, type OpenedProject } from "@mockvia/protocol";
import {
  missingVariables,
  type ProposalChoices,
  proposeMocks,
  readEnv,
} from "@mockvia/proxy";
import type { MockFile, StateItem } from "@mockvia/schema";
import {
  projectFileName,
  routesFolderName,
  saveMock,
  saveProject,
} from "@mockvia/schema/project-folder";
import {
  createResource,
  createStore,
  editProject,
  editProxy,
  editProxyHeader,
  editResource,
  editSeed,
  noTarget,
  removeProxy,
  removeProxyHeader,
  removeResource,
  removeStore,
  saveResourceSeed,
} from "./edits.js";
import { ProjectSession, type Send } from "./project-session.js";
import { type LocalHandlers, withRemote } from "./remote-handlers.js";
import type { Host } from "./server.js";

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

export function createHandlers(
  version: string,
  send: Send,
  cli: readonly string[] = ["mockvia"],
): Host {
  const sessions = new Map<string, Promise<ProjectSession>>();

  const sessionOf = (path: string): Promise<ProjectSession> => {
    const current = sessions.get(path);
    if (current) return current;
    const opening = ProjectSession.open(path, version, send);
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

  const proposalOf = async (
    path: string,
    choices: Partial<ProposalChoices>,
    current?: readonly MockFile[],
  ) => {
    const { engine } = await engineOf(path);
    const { recorder } = engine;
    const mocks = current ?? engine.mocks;
    const proposal = proposeMocks(recorder.exchanges, mocks, {
      merge: [],
      keepSecrets: [],
      ...choices,
    });
    const drop = (keys: readonly string[]) =>
      recorder.drop(keys.flatMap((key) => proposal.exchangesOf.get(key) ?? []));
    return { engine, proposal, drop };
  };

  const handlers: LocalHandlers = {
    "engine.info": async () => ({ version }),
    "mcp.setup": async ({ path, client, isReadOnly }) => ({
      text: setupText({
        client,
        isReadOnly,
        command: cli,
        folder: path,
        isWindows: process.platform === "win32",
      }),
    }),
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
      if (response === null) engine.shared.clearOverride(mock);
      else engine.shared.setOverride(mock, response);
      session.changed();
      return null;
    },
    "override.reset": async ({ path }) => {
      const { session, engine } = await engineOf(path);
      engine.shared.resetOverrides();
      session.changed();
      return null;
    },
    "preset.save": async ({ path, ...preset }) => {
      const { session, engine } = await engineOf(path);
      const active = engine.shared.activePreset?.name;
      await session.change((loaded) => editPreset(loaded, preset));
      if (active !== undefined && active === preset.previousName) {
        engine.shared.applyPreset(preset.name);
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
      engine.shared.applyPreset(name);
      session.changed();
      return null;
    },
    "socket.send": async ({ path, mock, connection, message }) =>
      (await engineOf(path)).engine.sockets.send(mock, {
        response:
          "response" in message ? message.response : { messages: [message] },
        connection: connection ?? undefined,
      }),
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
    "coverage.read": async ({ path }) =>
      (await engineOf(path)).engine.shared.coverage,
    "coverage.start": async ({ path }) => {
      const { session, engine } = await engineOf(path);
      engine.shared.startCoverage();
      session.coverageChanged();
      return null;
    },
    "state.read": async ({ path, name, session }) =>
      (await engineOf(path)).engine.peek(session).readState(name),
    "state.write": async ({ path, name, items }) => {
      const { session, engine } = await engineOf(path);
      engine.shared.writeState(name, items as unknown as StateItem[]);
      session.stateChanged();
      return null;
    },
    "state.reset": async ({ path, name }) => {
      const { session, engine } = await engineOf(path);
      engine.shared.resetState(name);
      session.stateChanged();
      return null;
    },
    "state.counts": async ({ path }) => ({
      ...(await engineOf(path)).engine.shared.stateCounts,
    }),
    "sessions.read": async ({ path }) =>
      (await engineOf(path)).engine.sessions.list(),
    "sessions.end": async ({ path, name }) => {
      const { session, engine } = await engineOf(path);
      engine.sessions.end(name);
      session.sessionsChanged();
      return null;
    },
    "proxy.save": async ({ path, changes }) => {
      await (await sessionOf(path)).change((loaded) =>
        editProxy(loaded, changes),
      );
      return null;
    },
    "proxy.remove": async ({ path }) => {
      await (await sessionOf(path)).change(removeProxy);
      return null;
    },
    "proxy.saveHeader": async ({ path, name, value }) => {
      await (await sessionOf(path)).change((loaded) =>
        editProxyHeader(loaded, name, value),
      );
      return null;
    },
    "proxy.removeHeader": async ({ path, name }) => {
      await (await sessionOf(path)).change((loaded) =>
        removeProxyHeader(loaded, name),
      );
      return null;
    },
    "record.start": async ({ path }) => {
      const { engine } = await engineOf(path);
      if (!engine.project.proxy) throw noTarget();
      engine.recorder.start();
      return null;
    },
    "record.stop": async ({ path }) => {
      (await engineOf(path)).engine.recorder.stop();
      return null;
    },
    "record.read": async ({ path, ...choices }) => {
      const { engine, proposal } = await proposalOf(path, choices);
      const { headers = {} } = engine.project.proxy ?? {};
      return {
        mocks: proposal.mocks,
        suggestions: proposal.suggestions,
        skipped: engine.recorder.skipped,
        missingVariables: missingVariables(headers, await readEnv(path)),
      };
    },
    "record.save": async ({ path, keys, ...choices }) => {
      const session = await sessionOf(path);
      const saved: string[] = [];
      await session.change(async (loaded) => {
        const { proposal, drop } = await proposalOf(
          path,
          choices,
          loaded.mocks,
        );
        const wanted = proposal.mocks.filter(({ key }) => keys.includes(key));
        for (const { mock } of wanted) await saveMock(path, mock);
        saved.push(...wanted.map(({ mock }) => mock.id));
        drop(wanted.map(({ key }) => key));
      });
      return { saved };
    },
    "record.drop": async ({ path, keys, merge }) => {
      const { drop } = await proposalOf(path, { merge });
      drop(keys);
      return null;
    },
    "import.read": async ({ path, location, ...choices }) => {
      const { project, mocks } = (await sessionOf(path)).content.loaded;
      const target = project.proxy && new URL(project.proxy.target).pathname;
      return readImport(locationOf(path, location), {
        mocks,
        ...choices,
        targetPath: target?.replace(/\/+$/, "") ?? "",
      });
    },
    "import.save": async ({ path, mocks }) =>
      (await sessionOf(path)).change((loaded) => saveImported(loaded, mocks)),
    "drift.read": async ({ path }) => {
      const { mocks } = (await sessionOf(path)).content.loaded;
      return currentDrifts(await readReport(path), mocks);
    },
    "drift.check": async ({ path, against, mock }) => {
      const session = await sessionOf(path);
      const { loaded } = session.content;
      const drifts = await checkProject(loaded, { against, mock });
      session.changed();
      return drifts;
    },
    "drift.schedule": async ({ path, settings }) => {
      if (settings) (await sessionOf(path)).driftTimer.set(settings);
      else (await sessions.get(path))?.driftTimer.stop();
      return null;
    },
    "drift.failures": async ({ path }) =>
      (await sessionOf(path)).driftTimer.failures,
    "drift.propose": async ({ path, ...options }) =>
      proposeFix((await sessionOf(path)).content.loaded, options),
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
    "resource.create": async ({ path, from, ...resource }) => {
      const source = from === null ? null : locationOf(path, from);
      await (await sessionOf(path)).change((loaded) =>
        createResource(loaded, { ...resource, from: source }),
      );
      return null;
    },
    "resource.update": async ({ path, ...edit }) =>
      (await sessionOf(path)).change((loaded) => editResource(loaded, edit)),
    "resource.saveSeed": async ({ path, name }) => {
      const { session, engine } = await engineOf(path);
      const { data } = engine.shared.resourceOf(name);
      await session.change((loaded) => saveResourceSeed(loaded, name, data));
      return null;
    },
    "resource.delete": async ({ path, name }) =>
      (await sessionOf(path)).change((loaded) => removeResource(loaded, name)),
  };

  return {
    handlers: withRemote(handlers, send),
    close: async () => {
      await Promise.all([...sessions.keys()].map(close));
    },
  };
}
