import { writeFile } from "node:fs/promises";
import {
  type BrokenProject,
  HostError,
  isRemote,
  type Method,
  type MethodHandlers,
} from "@mockvia/protocol";
import type { Send } from "./project-session.js";
import { onlyOnThisComputer, RemoteProject } from "./remote-project.js";

type RemoteHandlers = Pick<
  MethodHandlers,
  | "remote.open"
  | "remote.reload"
  | "project.read"
  | "project.close"
  | "override.set"
  | "override.reset"
  | "preset.apply"
  | "socket.send"
  | "log.read"
  | "log.clear"
  | "log.export"
  | "coverage.read"
  | "coverage.start"
  | "state.read"
  | "sessions.read"
  | "sessions.end"
>;

type Handle = (params: object) => Promise<unknown>;

function createRemoteHandlers(send: Send): RemoteHandlers {
  const projects = new Map<string, RemoteProject>();

  const remoteOf = (path: string): RemoteProject => {
    const project = projects.get(path);
    if (!project) {
      throw new HostError("refused", `ยังไม่ได้ต่อ server ${path}`);
    }
    return project;
  };

  return {
    "remote.open": ({ path, token }) => {
      const project = new RemoteProject(path, token, send);
      projects.set(path, project);
      return project.describe();
    },
    "remote.reload": async ({ path }) => remoteOf(path).reload(),
    "project.read": async ({ path }) => {
      const notConnected: BrokenProject = {
        path,
        state: "notConnected",
        problems: [],
      };
      return projects.get(path)?.describe() ?? notConnected;
    },
    "project.close": async ({ path }) => {
      projects.delete(path);
      return null;
    },
    "override.set": async ({ path, mock, response }) => {
      const project = remoteOf(path);
      await project.ask((client) =>
        response === null
          ? client.clearOverride(mock)
          : client.setOverride(mock, response),
      );
      project.changed();
      return null;
    },
    "override.reset": async ({ path }) => {
      const project = remoteOf(path);
      await project.ask((client) => client.reset());
      project.changed();
      return null;
    },
    "preset.apply": async ({ path, name }) => {
      const project = remoteOf(path);
      await project.ask((client) => client.applyPreset(name));
      project.changed();
      return null;
    },
    "socket.send": async ({ path, mock, connection, message }) => {
      const { sent } = await remoteOf(path).ask((client) =>
        client.sendToSocket(mock, {
          ...message,
          ...(connection !== null && { connection }),
        }),
      );
      return sent;
    },
    "log.read": async ({ path }) => remoteOf(path).readLog(),
    "log.clear": async ({ path }) => {
      await remoteOf(path).clearLog();
      return null;
    },
    "log.export": async ({ path, to }) => {
      const har = await remoteOf(path).toHar();
      await writeFile(to, `${JSON.stringify(har, undefined, 2)}\n`);
      return null;
    },
    "coverage.read": async ({ path }) =>
      remoteOf(path).ask((client) => client.coverage()),
    "coverage.start": async ({ path }) => {
      const project = remoteOf(path);
      await project.ask((client) => client.startCoverage());
      project.coverageChanged();
      return null;
    },
    "state.read": async ({ path, name, session }) => {
      const { items } = await remoteOf(path).ask((client) =>
        (session === undefined
          ? client
          : client.withSession(session)
        ).readState(name),
      );
      return items;
    },
    "sessions.read": async ({ path }) => {
      const { sessions } = await remoteOf(path).ask((client) =>
        client.sessions(),
      );
      return sessions;
    },
    "sessions.end": async ({ path, name }) => {
      const project = remoteOf(path);
      await project.ask((client) => client.endSession(name));
      project.sessionsChanged();
      return null;
    },
  };
}

export type LocalHandlers = Omit<
  MethodHandlers,
  "remote.open" | "remote.reload"
>;

export function withRemote(local: LocalHandlers, send: Send): MethodHandlers {
  const remote = createRemoteHandlers(send);
  const choose =
    (name: Method): Handle =>
    async (params) => {
      const isForServer = "path" in params && isRemote(String(params.path));
      const handlers: Partial<Record<Method, unknown>> = isForServer
        ? remote
        : local;
      const handle = handlers[name] as Handle | undefined;
      if (!handle) throw onlyOnThisComputer();
      return handle(params);
    };
  const names = [...Object.keys(local), ...Object.keys(remote)] as Method[];
  return Object.fromEntries(
    names.map((name) => [name, choose(name)]),
  ) as unknown as MethodHandlers;
}
