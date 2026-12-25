import {
  MockEngine,
  type MockServer,
  type ProjectWatcher,
  type Reply,
  startServer,
  watchFolder,
} from "@mockvia/engine";
import {
  type EngineEvent,
  HostError,
  type OpenedProject,
  type ParamsOf,
} from "@mockvia/protocol";
import {
  type Diagnostic,
  type MockFile,
  MockviaError,
  parseMock,
} from "@mockvia/schema";
import {
  type LoadedProject,
  loadProject,
} from "@mockvia/schema/project-folder";

export type Send = (event: EngineEvent) => void;

interface Content {
  loaded: LoadedProject;
  engine: MockEngine;
}

export class ProjectSession {
  readonly path: string;
  readonly #send: Send;
  #content: Content | undefined;
  #problems: readonly Diagnostic[] = [];
  #server: MockServer | undefined;
  #watcher: ProjectWatcher | undefined;
  #lastChange: Promise<unknown> = Promise.resolve();

  private constructor(path: string, send: Send) {
    this.path = path;
    this.#send = send;
  }

  static async open(path: string, send: Send): Promise<ProjectSession> {
    const session = new ProjectSession(path, send);
    await session.#reload();
    session.#watcher = await watchFolder(
      path,
      (loaded) => {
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
      overrides: engine.overrides,
      preset: engine.activePreset ?? null,
      server: this.#server
        ? { url: this.#server.url, port: this.#server.port }
        : null,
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
    engine.resetState();
    this.changed();
    this.stateChanged();
  }

  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = undefined;
    await server?.close();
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
    const trial = new MockEngine({
      ...loaded,
      mocks: withMock(loaded.mocks, draft, previousId),
    });
    for (const name of engine.stateNames) {
      trial.writeState(name, engine.readState(name));
    }
    return trial.preview(request);
  }

  async close(): Promise<void> {
    await this.#watcher?.close();
    await this.#server?.close();
  }

  #inTurn<Result>(run: () => Promise<Result>): Promise<Result> {
    const running = this.#lastChange.then(run);
    this.#lastChange = running.catch(() => undefined);
    return running;
  }

  async #reload(): Promise<void> {
    try {
      this.#take(await loadProject(this.path));
    } catch (error) {
      if (!(error instanceof MockviaError)) throw error;
      this.#problems = error.diagnostics;
    }
  }

  #take(loaded: LoadedProject): void {
    this.#problems = [];
    if (this.#content) {
      this.#content.engine.load(loaded);
      this.#content.loaded = loaded;
      this.stateChanged();
      return;
    }
    const engine = new MockEngine(loaded);
    engine.log.subscribe((event) => {
      this.#send({ type: "log", path: this.path, event });
      if (event.type === "added" && event.entry.stateChange) {
        this.stateChanged();
      }
    });
    let wasRecording = false;
    engine.recorder.subscribe(() => {
      this.#send({ type: "recordChanged", path: this.path });
      const { recording } = engine.recorder;
      if (recording !== wasRecording) this.changed();
      wasRecording = recording;
    });
    this.#content = { loaded, engine };
  }
}

function withMock(
  mocks: readonly MockFile[],
  draft: MockFile,
  previousId: string | null,
): MockFile[] {
  const position = (mock: MockFile) => mock.order ?? 0;
  return [...mocks.filter(({ id }) => id !== previousId), draft].sort(
    (left, right) =>
      position(left) - position(right) || (left.id < right.id ? -1 : 1),
  );
}
