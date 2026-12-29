import type {
  ConnectionsAnswer,
  ControlErrorCode,
  CoverageReport,
  Diagnostic,
  DriftAnswer,
  DriftRequest,
  ErrorAnswer,
  Health,
  LogAnswer,
  LogFilter,
  MatchAnswer,
  OverridesAnswer,
  ReloadAnswer,
  RoutesAnswer,
  SampleRequest,
  SentAnswer,
  SessionsAnswer,
  SocketSend,
  StateAnswer,
  StateItem,
} from "./contract.js";

export const defaultControlUrl = "http://127.0.0.1:4100";

export class ControlError extends Error {
  readonly code: ControlErrorCode | "UNREACHABLE" | "UNEXPECTED_ANSWER";
  readonly status: number | undefined;
  readonly problems: readonly Diagnostic[];

  constructor(
    code: ControlError["code"],
    message: string,
    {
      status,
      problems = [],
      cause,
    }: {
      status?: number;
      problems?: readonly Diagnostic[] | undefined;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause });
    this.name = "ControlError";
    this.code = code;
    this.status = status;
    this.problems = problems;
  }
}

function errorIn(answer: unknown): ErrorAnswer["error"] | undefined {
  const { error } = (answer ?? {}) as Partial<ErrorAnswer>;
  return typeof error?.code === "string" && typeof error.message === "string"
    ? error
    : undefined;
}

export class ControlClient {
  readonly url: string;
  readonly session: string | undefined;
  readonly #token: string | undefined;

  constructor(
    url: string = defaultControlUrl,
    session?: string,
    token?: string,
  ) {
    this.url = url.replace(/\/+$/, "");
    this.session = session;
    this.#token = token;
  }

  withSession(session: string): ControlClient {
    return new ControlClient(this.url, session, this.#token);
  }

  sessions(): Promise<SessionsAnswer> {
    return this.#ask("GET", "sessions");
  }

  endSession(name: string): Promise<void> {
    return this.#ask("DELETE", `sessions/${encodeURIComponent(name)}`);
  }

  health(): Promise<Health> {
    return this.#ask("GET", "health");
  }

  reload(): Promise<ReloadAnswer> {
    return this.#ask("POST", "reload");
  }

  routes(): Promise<RoutesAnswer> {
    return this.#ask("GET", "routes");
  }

  setOverride(route: string, response: string): Promise<OverridesAnswer> {
    return this.#ask("PUT", `routes/${encodeURIComponent(route)}/override`, {
      response,
    });
  }

  clearOverride(route: string): Promise<OverridesAnswer> {
    return this.#ask("DELETE", `routes/${encodeURIComponent(route)}/override`);
  }

  applyPreset(name: string): Promise<OverridesAnswer> {
    return this.#ask("PUT", "preset", { name });
  }

  reset(): Promise<OverridesAnswer> {
    return this.#ask("POST", "reset");
  }

  log({ after, before, route }: LogFilter = {}): Promise<LogAnswer> {
    return this.#ask("GET", "log", undefined, {
      ...(after !== undefined && { after: String(after) }),
      ...(before !== undefined && { before: String(before) }),
      ...(route !== undefined && { route }),
    });
  }

  clearLog(): Promise<void> {
    return this.#ask("DELETE", "log");
  }

  match(request: SampleRequest): Promise<MatchAnswer> {
    return this.#ask("POST", "match", request);
  }

  connections(): Promise<ConnectionsAnswer> {
    return this.#ask("GET", "ws");
  }

  sendToSocket(route: string, message: SocketSend): Promise<SentAnswer> {
    return this.#ask("POST", `ws/${encodeURIComponent(route)}/send`, message);
  }

  startCoverage(): Promise<CoverageReport> {
    return this.#ask("POST", "coverage/start");
  }

  coverage(): Promise<CoverageReport> {
    return this.#ask("GET", "coverage");
  }

  readState(name: string): Promise<StateAnswer> {
    return this.#ask("GET", `state/${encodeURIComponent(name)}`);
  }

  writeState(name: string, items: StateItem[]): Promise<StateAnswer> {
    return this.#ask("PUT", `state/${encodeURIComponent(name)}`, { items });
  }

  resetState(name?: string): Promise<void> {
    return this.#ask("POST", "state/reset", { name });
  }

  checkDrift(request: DriftRequest = {}): Promise<DriftAnswer> {
    return this.#ask("POST", "drift", request);
  }

  drift(): Promise<DriftAnswer> {
    return this.#ask("GET", "drift");
  }

  async #ask<Answer>(
    method: string,
    path: string,
    body?: object,
    filter: Record<string, string> = {},
  ): Promise<Answer> {
    const query = new URLSearchParams(filter);
    if (this.session !== undefined) query.set("session", this.session);
    const target = query.size > 0 ? `${path}?${query}` : path;
    const { status, text } = await this.#send(method, target, body);
    if (status === 204) return undefined as Answer;
    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      throw this.#unexpected(status);
    }
    if (status >= 200 && status < 300) return answer as Answer;
    const error = errorIn(answer);
    if (!error) throw this.#unexpected(status);
    const { code, message, problems } = error;
    throw new ControlError(code, message, { status, problems });
  }

  async #send(method: string, path: string, body: object | undefined) {
    try {
      const reply = await fetch(`${this.url}/__mockvia/${path}`, {
        method,
        headers: {
          ...(this.#token !== undefined && {
            Authorization: `Bearer ${this.#token}`,
          }),
          ...(body && { "Content-Type": "application/json" }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      return { status: reply.status, text: await reply.text() };
    } catch (cause) {
      throw new ControlError(
        "UNREACHABLE",
        `ต่อ Mockvia ที่ ${this.url} ไม่ได้ ให้กดเริ่ม mock server ในแอป หรือสั่ง mockvia serve`,
        { cause },
      );
    }
  }

  #unexpected(status: number): ControlError {
    return new ControlError(
      "UNEXPECTED_ANSWER",
      `${this.url} ไม่ใช่ control API ของ Mockvia (HTTP ${status}) ให้ตรวจ port`,
      { status },
    );
  }
}
