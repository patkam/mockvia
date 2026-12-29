import { randomUUID } from "node:crypto";
import { Recorder } from "@mockvia/proxy";
import {
  defaultMatchBodyBytes,
  type GraphqlOperation,
  graphqlMatches,
  type MockFile,
  type MockResponse,
  mostRepeats,
  operationText,
  type ProjectFile,
} from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { EngineError } from "./engine-error.js";
import { fakeFor } from "./fake.js";
import {
  graphqlRequestOf,
  isUnknownQuery,
  onlyAsked,
  StoredQueries,
  unknownQueryResponse,
} from "./graphql.js";
import {
  type Checked,
  type CompiledMatcher,
  compileMatchers,
} from "./matcher.js";
import type { Render, RenderContext } from "./render.js";
import { type MockRequest, type RequestView, viewRequest } from "./request.js";
import { RequestLog } from "./request-log.js";
import { compileResourceResponse } from "./resource-response.js";
import {
  compileResponse,
  errorResponse,
  type RenderedResponse,
} from "./response.js";
import { MockSession, type SessionContent } from "./session.js";
import { sessionIn } from "./session-name.js";
import { Sessions } from "./sessions.js";
import {
  compareRank,
  compileUrl,
  type Params,
  type UrlPattern,
} from "./url-pattern.js";

export type Outcome =
  "matcher" | "default" | "override" | "no-matcher" | "no-mock";

export interface TriedMatcher extends Checked {
  id: string;
}

export interface MatchResult {
  outcome: Outcome;
  mock?: string;
  matcher?: string;
  response?: string;
  graphql?: GraphqlOperation;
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

function compileAnswer(
  response: MockResponse,
  isGraphql: boolean,
): Render<RenderedResponse> {
  return response.resource === undefined
    ? compileResponse(response, isGraphql ? onlyAsked : undefined)
    : compileResourceResponse(response, response.resource);
}

function compileMock(mock: MockFile): CompiledMock {
  return {
    mock,
    pattern: compileUrl(mock.url),
    matchers: compileMatchers(mock.matchers ?? []),
    responses: new Map(
      Object.entries(mock.responses).map(([id, response]) => [
        id,
        compileAnswer(response, mock.graphql !== undefined),
      ]),
    ),
  };
}

function graphqlRank({ mock: { graphql } }: CompiledMock): number {
  if (!graphql) return 3;
  if (graphql.operation !== undefined) return 0;
  return graphql.field === undefined ? 2 : 1;
}

function compareMocks(left: CompiledMock, right: CompiledMock): number {
  const byUrl = compareRank(left.pattern.rank, right.pattern.rank);
  if (byUrl !== 0 || left.pattern.rank[0] === regexRank[0]) return byUrl;
  return (
    graphqlRank(left) - graphqlRank(right) ||
    Number(left.mock.method === "ANY") - Number(right.mock.method === "ANY")
  );
}

export type ResourceListener = (name: string) => void;

export class MockEngine {
  readonly log = new RequestLog();
  readonly recorder = new Recorder();
  readonly shared: MockSession;
  readonly sessions: Sessions;
  readonly #resourceListeners = new Set<ResourceListener>();
  readonly #queries = new StoredQueries();
  #loaded: LoadedProject;
  #recordPaths: UrlPattern[] = [];
  #mocks: CompiledMock[] = [];

  constructor(loaded: LoadedProject) {
    const content = this.#compile(loaded);
    this.#loaded = loaded;
    this.shared = new MockSession(content, (name) => {
      for (const listener of this.#resourceListeners) listener(name);
    });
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

  onResourceChange(listener: ResourceListener): () => void {
    this.#resourceListeners.add(listener);
    return () => this.#resourceListeners.delete(listener);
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
    return this.#respond(this.#view(request), session, true);
  }

  handle(request: MockRequest): Reply {
    const session = this.use(sessionIn(request.headers));
    const view = this.#view(request);
    if (this.#queries.mustAsk(view) && this.#hasGraphql(view)) {
      const { graphql } = this.#choose(view, session).match;
      const match: MatchResult = { outcome: "no-mock", params: {}, tried: [] };
      const warnings = [
        "client ส่งแค่ hash ของ query Mockvia จึงขอ query เต็มก่อน แล้ว client จะส่งมาใหม่เอง",
      ];
      return {
        match: { ...match, ...(graphql && { graphql }) },
        ...unknownQueryResponse(),
        warnings,
      };
    }
    const reply = this.#respond(view, session, false);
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
    return this.#queries.filled(viewRequest(request, matchBodyBytes));
  }

  #hasGraphql({ path, segments }: RequestView): boolean {
    return this.#mocks.some(
      ({ mock, pattern }) => mock.graphql && pattern.match(path, segments),
    );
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
    const sent = graphqlRequestOf(request);
    const operation = sent && { graphql: sent.read.operation };
    const base = {
      request,
      now,
      resource: (name: string) => session.resourceOf(name),
      uuid: () => randomUUID(),
      fake: fakeFor(request, this.project.fake),
      repeats: { left: mostRepeats },
      warn: () => {},
    };
    for (const chosen of this.#mocks) {
      const { mock, pattern } = chosen;
      if (mock.graphql) {
        if (!sent || !graphqlMatches(mock.graphql, sent.read.operation)) {
          continue;
        }
      } else if (mock.method !== "ANY" && mock.method !== request.method) {
        continue;
      }
      const params = pattern.match(request.path, request.segments);
      if (!params) continue;
      const context = {
        ...base,
        ...(mock.graphql && sent && { request: sent.view, graphql: sent.read }),
        params,
        store:
          mock.state === undefined ? undefined : session.storeOf(mock.state),
      };
      const match = this.#pick(chosen, context, session);
      return { match: { ...match, ...operation }, chosen, context };
    }
    return {
      match: { outcome: "no-mock", ...operation, params: {}, tried: [] },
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
    for (const { id, response, check } of matchers) {
      const checked = check(context);
      tried.push({ id, ...checked });
      if (checked.matched) {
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
    isPreview: boolean,
  ): Reply {
    const { match, chosen, context } = this.#choose(request, session);
    const warnings = new Set<string>();
    const render = (): RenderedResponse => {
      if (!chosen) return this.#withoutMock(request, match.graphql);
      if (match.response === undefined) return this.#withoutMatcher(match);
      const { store } = context;
      const respond = chosen.responses.get(match.response);
      const { fake } = chosen.mock.responses[match.response] as MockResponse;
      return (respond as Render<RenderedResponse>)({
        ...context,
        fake: fakeFor(request, { ...this.project.fake, ...fake }),
        repeats: { left: mostRepeats },
        store: isPreview ? store?.copy() : store,
        resource: (name) => {
          const resource = context.resource(name);
          return isPreview ? resource.copy() : resource;
        },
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

  #withoutMock(
    request: RequestView,
    graphql: GraphqlOperation | undefined,
  ): RenderedResponse {
    const { method, path } = request;
    const hasGraphql = this.#hasGraphql(request);
    if (hasGraphql && isUnknownQuery(request)) return unknownQueryResponse();
    const message =
      hasGraphql && graphql
        ? `Mockvia ไม่มี mock ของ GraphQL ${operationText(graphql)} ที่ ${path} ให้สร้าง mock นี้หรือตรวจชื่อ operation`
        : `Mockvia ไม่มี mock ของ ${method} ${path} ให้สร้าง mock นี้หรือตรวจ method กับ URL`;
    return errorResponse(new EngineError("MOCK_NOT_FOUND", message), {
      method,
      path,
      ...(graphql && { graphql }),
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
