import { randomUUID } from "node:crypto";
import { Recorder } from "@mockvia/proxy";
import {
  defaultMatchBodyBytes,
  type MockFile,
  type ProjectFile,
} from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { EngineError } from "./engine-error.js";
import {
  type CompiledMatcher,
  compileMatchers,
  type Mismatch,
} from "./matcher.js";
import type { Render, RenderContext } from "./render.js";
import { type MockRequest, type RequestView, viewRequest } from "./request.js";
import { RequestLog } from "./request-log.js";
import {
  compileResponse,
  errorResponse,
  type RenderedResponse,
} from "./response.js";
import { MockSession, type SessionContent } from "./session.js";
import { sessionIn } from "./session-name.js";
import { Sessions } from "./sessions.js";
import type { StateStore } from "./state-store.js";
import {
  compareRank,
  compileUrl,
  type Params,
  type UrlPattern,
} from "./url-pattern.js";

export type Outcome =
  "matcher" | "default" | "override" | "no-matcher" | "no-mock";

export interface TriedMatcher {
  id: string;
  matched: boolean;
  mismatches: Mismatch[];
}

export interface MatchResult {
  outcome: Outcome;
  mock?: string;
  matcher?: string;
  response?: string;
  params: Params;
  tried: TriedMatcher[];
}

export interface Reply extends RenderedResponse {
  match: MatchResult;
  warnings: string[];
}

interface CompiledMock {
  mock: MockFile;
  pattern: UrlPattern;
  matchers: CompiledMatcher[];
  responses: Map<string, Render<RenderedResponse>>;
}

const regexRank = compileUrl({ regex: "" }).rank;

function compileMock(mock: MockFile): CompiledMock {
  return {
    mock,
    pattern: compileUrl(mock.url),
    matchers: compileMatchers(mock.matchers ?? []),
    responses: new Map(
      Object.entries(mock.responses).map(([id, response]) => [
        id,
        compileResponse(response),
      ]),
    ),
  };
}

function compareMocks(left: CompiledMock, right: CompiledMock): number {
  const byUrl = compareRank(left.pattern.rank, right.pattern.rank);
  if (byUrl !== 0 || left.pattern.rank[0] === regexRank[0]) return byUrl;
  return (
    Number(left.mock.method === "ANY") - Number(right.mock.method === "ANY")
  );
}

export class MockEngine {
  readonly log = new RequestLog();
  readonly recorder = new Recorder();
  readonly shared: MockSession;
  readonly sessions: Sessions;
  #loaded: LoadedProject;
  #recordPaths: UrlPattern[] = [];
  #mocks: CompiledMock[] = [];

  constructor(loaded: LoadedProject) {
    const content = this.#compile(loaded);
    this.#loaded = loaded;
    this.shared = new MockSession(content);
    this.sessions = new Sessions(content);
  }

  get loaded(): LoadedProject {
    return this.#loaded;
  }

  get project(): ProjectFile {
    return this.#loaded.project;
  }

  get folder(): string {
    return this.#loaded.folder;
  }

  get mocks(): MockFile[] {
    return this.#loaded.mocks;
  }

  load(loaded: LoadedProject): void {
    const content = this.#compile(loaded);
    this.#loaded = loaded;
    this.shared.load(content);
    this.sessions.load(content);
  }

  use(session: string | undefined): MockSession {
    return session === undefined ? this.shared : this.sessions.use(session);
  }

  peek(session: string | undefined): MockSession {
    return session === undefined ? this.shared : this.sessions.peek(session);
  }

  match(
    request: MockRequest,
    session = sessionIn(request.headers),
  ): MatchResult {
    return this.#choose(this.#view(request), this.peek(session)).match;
  }

  preview(request: MockRequest): Reply {
    const session = this.peek(sessionIn(request.headers));
    return this.#respond(this.#view(request), session, (store) => store.copy());
  }

  handle(request: MockRequest): Reply {
    const session = this.use(sessionIn(request.headers));
    const reply = this.#respond(this.#view(request), session, (store) => store);
    this.shared.count(reply.match);
    if (session !== this.shared) session.count(reply.match);
    return reply;
  }

  records(url: string): boolean {
    const { path, segments } = this.#view({ method: "GET", url });
    return (
      this.recorder.recording &&
      (this.#recordPaths.length === 0 ||
        this.#recordPaths.some((pattern) => pattern.match(path, segments)))
    );
  }

  toForward(
    request: MockRequest,
    session = sessionIn(request.headers),
  ): MatchResult | undefined {
    if (!this.project.proxy) return undefined;
    const match = this.match(request, session);
    const isForwarded =
      match.outcome === "no-mock" ||
      (match.outcome === "no-matcher" && this.records(request.url));
    return isForwarded ? match : undefined;
  }

  hasMockFor(method: string, url: string): boolean {
    const view = this.#view({ method, url });
    return this.#mocks.some(
      ({ mock, pattern }) =>
        mock.method === view.method &&
        pattern.match(view.path, view.segments) !== undefined,
    );
  }

  #view(request: MockRequest): RequestView {
    const { matchBodyBytes = defaultMatchBodyBytes } = this.project;
    return viewRequest(request, matchBodyBytes);
  }

  #compile(loaded: LoadedProject): SessionContent {
    const { project, mocks } = loaded;
    const compiled = mocks.map(compileMock);
    this.#recordPaths = (project.proxy?.record ?? []).map(compileUrl);
    if (!project.proxy) this.recorder.stop();
    this.#mocks = compiled.toSorted(compareMocks);
    return {
      loaded,
      mocks: new Map(compiled.map((mock) => [mock.mock.id, mock])),
    };
  }

  #choose(
    request: RequestView,
    session: MockSession,
  ): {
    match: MatchResult;
    chosen?: CompiledMock;
    context: RenderContext;
  } {
    const now = new Date().toISOString();
    const base = { request, now, uuid: () => randomUUID(), warn: () => {} };
    for (const chosen of this.#mocks) {
      const { mock, pattern } = chosen;
      if (mock.method !== "ANY" && mock.method !== request.method) continue;
      const params = pattern.match(request.path, request.segments);
      if (!params) continue;
      const context = {
        ...base,
        params,
        store:
          mock.state === undefined ? undefined : session.storeOf(mock.state),
      };
      const match = this.#pick(chosen, context, session);
      return { match, chosen, context };
    }
    return {
      match: { outcome: "no-mock", params: {}, tried: [] },
      context: { ...base, params: {}, store: undefined },
    };
  }

  #pick(
    { mock, matchers }: CompiledMock,
    context: RenderContext,
    session: MockSession,
  ): MatchResult {
    const { params } = context;
    const found = { mock: mock.id, params };
    const override = session.overrideOf(mock.id);
    if (override !== undefined) {
      return { outcome: "override", ...found, response: override, tried: [] };
    }
    const tried: TriedMatcher[] = [];
    for (const { id, response, mismatches } of matchers) {
      const reasons = mismatches(context);
      const matched = reasons.length === 0;
      tried.push({ id, matched, mismatches: reasons });
      if (matched) {
        return { outcome: "matcher", ...found, matcher: id, response, tried };
      }
    }
    return mock.default === undefined
      ? { outcome: "no-matcher", ...found, tried }
      : { outcome: "default", ...found, response: mock.default, tried };
  }

  #respond(
    request: RequestView,
    session: MockSession,
    open: (store: StateStore) => StateStore,
  ): Reply {
    const { match, chosen, context } = this.#choose(request, session);
    const warnings = new Set<string>();
    const render = (): RenderedResponse => {
      if (!chosen) return this.#withoutMock(request);
      if (match.response === undefined) return this.#withoutMatcher(match);
      const { store } = context;
      const respond = chosen.responses.get(match.response);
      return (respond as Render<RenderedResponse>)({
        ...context,
        store: store && open(store),
        warn: (message) => warnings.add(message),
      });
    };
    try {
      return { match, ...render(), warnings: [...warnings] };
    } catch (error) {
      if (!(error instanceof EngineError)) throw error;
      return { match, ...errorResponse(error), warnings: [error.message] };
    }
  }

  #withoutMock({ method, path }: RequestView): RenderedResponse {
    const message = `Mockvia ไม่มี mock ของ ${method} ${path} ให้สร้าง mock นี้หรือตรวจ method กับ URL`;
    return errorResponse(new EngineError("MOCK_NOT_FOUND", message), {
      method,
      path,
    });
  }

  #withoutMatcher({ mock, tried }: MatchResult): RenderedResponse {
    const message = `mock "${mock}" ไม่มี matcher ที่ตรงกับ request นี้ และไม่ได้ตั้ง default response`;
    return errorResponse(new EngineError("MATCHER_NOT_FOUND", message), {
      mock,
      matchers: tried.map(({ id, mismatches }) => ({ id, mismatches })),
    });
  }
}

export function matchHeader(
  { outcome, mock, matcher, response }: MatchResult,
  isForwarded = false,
): string {
  if (isForwarded) return mock === undefined ? "proxy" : `${mock}; proxy`;
  if (mock === undefined) return "none";
  if (outcome === "no-matcher") return `${mock}; none`;
  const by = outcome === "matcher" ? `matcher=${matcher}` : outcome;
  return `${mock}; ${by}; response=${response}`;
}
