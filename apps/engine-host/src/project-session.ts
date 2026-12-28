import { isDeepStrictEqual } from "node:util";
import {
  type ControlChange,
  type Reloaded,
  startControlApi,
} from "@mockvia/control-api";
import { checkNames, mocksWith } from "@mockvia/edits";
import {
  EngineError,
  keepResources,
  type LocalServer,
  MockEngine,
  type MockServer,
  type ProjectWatcher,
  type Reply,
  type ResourceKeeper,
  startServer,
  watchFolder,
} from "@mockvia/engine";
import {
  type ControlState,
  type EngineEvent,
  HostError,
  type OpenedProject,
  type ParamsOf,
} from "@mockvia/protocol";
import {
  type Diagnostic,
  MockviaError,
  parseMock,
  resourceCollections,
} from "@mockvia/schema";
import {
  type LoadedProject,
  loadProject,
} from "@mockvia/schema/project-folder";
import { DriftTimer } from "./drift-timer.js";

export type Send = (event: EngineEvent) => void;

type Control = LocalServer | { problem: string };

interface Content {
  loaded: LoadedProject;
  engine: MockEngine;
  keeper: ResourceKeeper;
}

export class ProjectSession {
  readonly path: string;
  readonly driftTimer: DriftTimer;
  readonly #send: Send;
  readonly #version: string;
  #content: Content | undefined;
  #problems: readonly Diagnostic[] = [];
  #server: MockServer | undefined;
  #control: Control | undefined;
  #watcher: ProjectWatcher | undefined;
  #lastChange: Promise<unknown> = Promise.resolve();

  private constructor(path: string, version: string, send: Send) {
    this.path = path;
    this.#version = version;
    this.#send = send;
    this.driftTimer = new DriftTimer({
      loaded: () => this.#content?.loaded,
      onChecked: (news) => send({ type: "driftChecked", path, news }),
    });
  }

  static async open(
    path: string,
    version: string,
    send: Send,
  ): Promise<ProjectSession> {
    const session = new ProjectSession(path, version, send);
    await session.#open();
    session.#watcher = await watchFolder(
      path,
      (loaded) => {
        if (session.#isCurrent(loaded)) return;
        session.#take(loaded);
        session.changed();
      },
      (problems) => {
        session.#problems = problems;
        session.changed();
      },
      (reload) => session.#inTurn(reload),
    );
    return session;
  }

  get content(): Content {
    if (!this.#content) {
      throw new HostError(
        "problems",
        "the project cannot be read",
        this.#problems,
      );
    }
    return this.#content;
  }

  describe(): OpenedProject {
    const { path } = this;
    const problems = [...this.#problems];
    if (!this.#content) return { path, state: "invalid", problems };
    const { loaded, engine } = this.#content;
    return {
      path,
      state: "ready",
      project: loaded.project,
      mocks: loaded.mocks,
      stores: loaded.stores,
      resources: loaded.resources.map(({ file: _file, seed, ...resource }) => ({
        ...resource,
        collections: resourceCollections({ name: resource.name, seed }),
      })),
      generated: Object.fromEntries(
        loaded.generated.map(({ mock, resource }) => [mock.id, resource]),
      ),
      overrides: engine.shared.overrides,
      preset: engine.shared.activePreset ?? null,
      server: this.#server
        ? { url: this.#server.url, port: this.#server.port }
        : null,
      control: controlState(this.#control),
      recording: engine.recorder.recording,
      warnings: loaded.warnings,
      problems,
    };
  }

  changed(): void {
    this.#send({ type: "projectChanged", path: this.path });
  }

  stateChanged(): void {
    this.#send({ type: "stateChanged", path: this.path });
  }

  coverageChanged(): void {
    this.#send({ type: "coverageChanged", path: this.path });
  }

  sessionsChanged(): void {
    this.#send({ type: "sessionsChanged", path: this.path });
  }

  async change<Result>(
    edit: (loaded: LoadedProject) => Promise<Result>,
  ): Promise<Result> {
    return this.#inTurn(async () => {
      const loaded = await loadProject(this.path);
      const result = await edit(loaded);
      this.#take(await loadProject(this.path));
      this.changed();
      return result;
    });
  }

  async start(): Promise<void> {
    if (this.#server) return;
    const { engine } = this.content;
    const server = await startServer(engine);
    this.#server = server;
    const control = await this.#openControl(engine, server);
    if (this.#server === server) this.#control = control;
    else await closeControl(control);
    engine.shared.resetState();
    engine.sessions.endAll();
    this.changed();
    this.stateChanged();
    this.sessionsChanged();
  }

  async stop(): Promise<void> {
    await this.#closeServers();
    this.changed();
  }

  test({
    mock,
    previousId,
    request,
  }: Omit<ParamsOf<"mock.test">, "path">): Reply {
    const { loaded, engine } = this.content;
    const { mock: draft } = parseMock(
      `${mock.id || "mock"}.yaml`,
      JSON.stringify(mock),
    );
    checkNames(loaded, draft);
    const trial = new MockEngine({
      ...loaded,
      mocks: mocksWith(loaded, previousId ?? undefined, draft),
    });
    for (const name of engine.shared.stateNames) {
      trial.shared.writeState(name, engine.shared.readState(name));
    }
    return trial.preview(request);
  }

  async close(): Promise<void> {
    this.driftTimer.stop();
    await this.#watcher?.close();
    await this.#closeServers();
    await this.#content?.keeper.close();
  }

  async #closeServers(): Promise<void> {
    const server = this.#server;
    const control = this.#control;
    this.#server = undefined;
    this.#control = undefined;
    await closeControl(control);
    await server?.close();
  }

  async #openControl(
    engine: MockEngine,
    mockServer: MockServer,
  ): Promise<Control> {
    try {
      return await startControlApi({
        engine,
        mockServer,
        version: this.#version,
        problems: () => this.#problems,
        reload: () => this.#inTurn(() => this.#readAgain()),
        onChange: (change) => this.#tell(change),
      });
    } catch (error) {
      if (!(error instanceof EngineError)) throw error;
      return { problem: error.message };
    }
  }

  #tell(change: ControlChange): void {
    if (change === "state") this.stateChanged();
    else if (change === "coverage") this.coverageChanged();
    else if (change === "sessions") this.sessionsChanged();
    else this.changed();
  }

  #inTurn<Result>(run: () => Promise<Result>): Promise<Result> {
    const running = this.#lastChange.then(() => {
      const keeper = this.#content?.keeper;
      return keeper ? keeper.inTurn(run) : run();
    });
    this.#lastChange = running.catch(() => undefined);
    return running;
  }

  async #readAgain(): Promise<Reloaded> {
    try {
      const loaded = await loadProject(this.path);
      this.#take(loaded);
      return { warnings: loaded.warnings };
    } catch (error) {
      if (error instanceof MockviaError) this.#problems = error.diagnostics;
      throw error;
    } finally {
      this.changed();
    }
  }

  async #open(): Promise<void> {
    try {
      this.#take(await loadProject(this.path));
    } catch (error) {
      if (!(error instanceof MockviaError)) throw error;
      this.#problems = error.diagnostics;
    }
  }

  #isCurrent(loaded: LoadedProject): boolean {
    return (
      this.#problems.length === 0 &&
      isDeepStrictEqual(loaded, this.#content?.loaded)
    );
  }

  #take(loaded: LoadedProject): void {
    this.#problems = [];
    if (this.#content) {
      this.#content.engine.load(loaded);
      this.#content.loaded = loaded;
      this.stateChanged();
      this.sessionsChanged();
      return;
    }
    const engine = new MockEngine(loaded);
    engine.log.subscribe((event) => {
      this.#send({ type: "log", path: this.path, event });
      if (event.type !== "added") return;
      const { session, stateChange } = event.entry;
      if (session !== undefined) this.sessionsChanged();
      else if (stateChange) this.stateChanged();
    });
    let wasRecording = false;
    engine.recorder.subscribe(() => {
      this.#send({ type: "recordChanged", path: this.path });
      const { recording } = engine.recorder;
      if (recording !== wasRecording) this.changed();
      wasRecording = recording;
    });
    const keeper = keepResources(engine, (problems) => {
      this.#problems = problems;
      this.changed();
    });
    this.#content = { loaded, engine, keeper };
  }
}

async function closeControl(control: Control | undefined): Promise<void> {
  if (control && "close" in control) await control.close();
}

function controlState(control: Control | undefined): ControlState | null {
  if (!control) return null;
  return "problem" in control
    ? control
    : { url: control.url, port: control.port };
}
