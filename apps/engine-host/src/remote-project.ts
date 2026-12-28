import { ControlClient, ControlError } from "@mockvia/control-client";
import { type HarLog, type LogEntry, toHar } from "@mockvia/engine";
import {
  HostError,
  type OpenedProject,
  type ReloadedRemote,
  type RemoteTrouble,
} from "@mockvia/protocol";
import type { Send } from "./project-session.js";

const mostEntries = 1000;

const troubles: Partial<Record<ControlError["code"], RemoteTrouble>> = {
  UNREACHABLE: "unreachable",
  UNAUTHORIZED: "unauthorized",
  UNEXPECTED_ANSWER: "notMockvia",
  ENDPOINT_NOT_FOUND: "notMockvia",
};

export const onlyOnThisComputer = () =>
  new HostError(
    "refused",
    "แก้ server ของทีมจากแอปไม่ได้ ให้แก้ในโปรเจกต์บนเครื่องนี้ แล้ว push ผ่าน git",
  );

export class RemoteProject {
  readonly #url: string;
  readonly #client: ControlClient;
  readonly #send: Send;
  #logId: string | undefined;
  #entries: LogEntry[] = [];

  constructor(url: string, token: string | null, send: Send) {
    this.#url = url;
    this.#client = new ControlClient(url, undefined, token ?? undefined);
    this.#send = send;
  }

  async describe(): Promise<OpenedProject> {
    const path = this.#url;
    try {
      const [health, { routes, presets, activePreset }] = await Promise.all([
        this.#client.health(),
        this.#client.routes(),
      ]);
      const { version, folder, readOnly, problems } = health;
      return {
        path,
        state: "ready",
        project: {
          name: health.project,
          presets: Object.fromEntries(
            presets.map(({ name, overrides }) => [name, overrides]),
          ),
        },
        mocks: routes.map(({ override: _override, ...mock }) => mock),
        stores: [],
        resources: [],
        generated: {},
        overrides: Object.fromEntries(
          routes.flatMap(({ id, override }) =>
            override === null ? [] : [[id, override]],
          ),
        ),
        preset: activePreset,
        server: { url: health.url, port: health.port },
        control: { url: path, port: health.controlPort },
        recording: false,
        remote: { url: path, version, folder, readOnly },
        warnings: [],
        problems,
      };
    } catch (error) {
      const state = error instanceof ControlError && troubles[error.code];
      if (!state) throw this.#explain(error);
      return { path, state, problems: [] };
    }
  }

  async reload(): Promise<ReloadedRemote> {
    const { mocks, commit } = await this.ask((client) => client.reload());
    this.changed();
    return { mocks, commit };
  }

  async readLog(): Promise<LogEntry[]> {
    const isUnfinished = ({ durationMs }: LogEntry) => durationMs === undefined;
    const unfinished = this.#entries.find(
      (entry) => isUnfinished(entry) && !entry.websocket,
    );
    const after = unfinished
      ? unfinished.id - 1
      : (this.#entries.at(-1)?.id ?? 0);
    const answer = await this.ask((client) => client.log({ after }));
    if (after > 0 && answer.logId !== this.#logId) {
      this.#entries = [];
      return this.readLog();
    }
    this.#logId = answer.logId;
    const known = await Promise.all(
      this.#entries
        .filter(({ id }) => id <= after)
        .map((entry) => (isUnfinished(entry) ? this.#readAgain(entry) : entry)),
    );
    this.#entries = [...known.flat(), ...answer.entries].slice(-mostEntries);
    return this.#entries;
  }

  async #readAgain({ id }: LogEntry): Promise<LogEntry[]> {
    const { entries } = await this.ask((client) =>
      client.log({ after: id - 1, before: id + 1 }),
    );
    return entries;
  }

  async clearLog(): Promise<void> {
    await this.ask((client) => client.clearLog());
    this.#send({ type: "log", path: this.#url, event: { type: "cleared" } });
  }

  async toHar(): Promise<HarLog> {
    return toHar(await this.readLog());
  }

  async ask<Answer>(
    run: (client: ControlClient) => Promise<Answer>,
  ): Promise<Answer> {
    try {
      return await run(this.#client);
    } catch (error) {
      throw this.#explain(error);
    }
  }

  changed(): void {
    this.#send({ type: "projectChanged", path: this.#url });
  }

  sessionsChanged(): void {
    this.#send({ type: "sessionsChanged", path: this.#url });
  }

  coverageChanged(): void {
    this.#send({ type: "coverageChanged", path: this.#url });
  }

  #explain(error: unknown): unknown {
    if (!(error instanceof ControlError)) return error;
    if (error.problems.length > 0) {
      return new HostError("problems", error.message, error.problems);
    }
    return new HostError("refused", this.#reasonOf(error));
  }

  #reasonOf({ code, message }: ControlError): string {
    if (code === "UNREACHABLE") {
      return `ต่อ server ${this.#url} ไม่ได้ ให้ตรวจ URL, network และว่า server ยังทำงานอยู่`;
    }
    if (code === "UNAUTHORIZED") {
      return `server ${this.#url} ไม่รับ token นี้ ให้ใส่ token ใหม่ในหน้าตั้งค่า`;
    }
    if (code === "READ_ONLY") {
      return `server ${this.#url} เปิดให้ดูอย่างเดียว จึงเปลี่ยนอะไรไม่ได้`;
    }
    return message;
  }
}
