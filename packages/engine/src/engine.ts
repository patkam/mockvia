import { randomUUID } from "node:crypto";
import { Recorder } from "@mockvia/proxy";
import {
  defaultMatchBodyBytes,
  didYouMean,
  type MockFile,
  type ProjectFile,
  type StateItem,
} from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { Coverage, type CoverageReport } from "./coverage.js";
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
import { StateStore } from "./state-store.js";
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

export interface ActivePreset {
  name: string;
  modified: boolean;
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

function listed(ids: readonly string[]): string {
  return ids.length > 0 ? `ที่มีคือ ${ids.join(", ")}` : "ตอนนี้ยังไม่มีเลย";
}

function notFound(
  code:
    | "MOCK_NOT_FOUND"
    | "RESPONSE_NOT_FOUND"
    | "PRESET_NOT_FOUND"
    | "STATE_NOT_FOUND",
  subject: string,
  name: string,
  known: readonly string[],
): EngineError {
  return new EngineError(
    code,
    `ไม่มี ${subject} "${name}" ${listed(known)}${didYouMean(name, known)}`,
  );
}

export class MockEngine {
  readonly log = new RequestLog();
  readonly recorder = new Recorder();
  readonly #coverage = new Coverage();
  #loaded!: LoadedProject;
  #recordPaths: UrlPattern[] = [];
  #mocks: CompiledMock[] = [];
  #byId = new Map<string, CompiledMock>();
  #stores = new Map<string, StateStore>();
  #overrides = new Map<string, string>();
  #preset: string | undefined;

  constructor(loaded: LoadedProject) {
    this.load(loaded);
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
    return [...this.#byId.values()].map(({ mock }) => mock);
  }

  get coverage(): CoverageReport {
    return this.#coverage.report(this.mocks);
  }

  get overrides(): Record<string, string> {
    return Object.fromEntries(this.#overrides);
  }

  get activePreset(): ActivePreset | undefined {
    if (this.#preset === undefined) return undefined;
    const wanted = Object.entries(this.#presetOf(this.#preset));
    return {
      name: this.#preset,
      modified:
        wanted.length !== this.#overrides.size ||
        wanted.some(
          ([mock, response]) => this.#overrides.get(mock) !== response,
        ),
    };
  }

  load(loaded: LoadedProject): void {
    const { project, mocks, stores } = loaded;
    const compiled = mocks.map(compileMock);
    this.#loaded = loaded;
    this.#recordPaths = (project.proxy?.record ?? []).map(compileUrl);
    if (!project.proxy) this.recorder.stop();
    this.#byId = new Map(compiled.map((mock) => [mock.mock.id, mock]));
    this.#mocks = compiled.toSorted(compareMocks);
    this.#overrides = new Map(
      [...this.#overrides].filter(([mock, response]) =>
        this.#byId.get(mock)?.responses.has(response),
      ),
    );
    if (
      this.#preset !== undefined &&
      !Object.hasOwn(project.presets ?? {}, this.#preset)
    ) {
      this.#preset = undefined;
    }
    this.#stores = new Map(
      stores.map((file) => {
        const current = this.#stores.get(file.name);
        return [
          file.name,
          current?.startsLike(file) ? current : new StateStore(file),
        ];
      }),
    );
  }

  match(request: MockRequest): MatchResult {
    return this.#choose(this.#view(request)).match;
  }

  preview(request: MockRequest): Reply {
    return this.#respond(this.#view(request), (store) => store.copy());
  }

  handle(request: MockRequest): Reply {
    const reply = this.#respond(this.#view(request), (store) => store);
    this.#coverage.count(reply.match);
    return reply;
  }

  startCoverage(): void {
    this.#coverage.start();
  }

  records(url: string): boolean {
    const { path, segments } = this.#view({ method: "GET", url });
    return (
      this.recorder.recording &&
      (this.#recordPaths.length === 0 ||
        this.#recordPaths.some((pattern) => pattern.match(path, segments)))
    );
  }

  toForward(request: MockRequest): MatchResult | undefined {
    if (!this.project.proxy) return undefined;
    const match = this.match(request);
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

  requireMock(mockId: string): void {
    this.#mock(mockId);
  }

  setOverride(mockId: string, responseId: string): void {
    const { responses } = this.#mock(mockId);
    if (!responses.has(responseId)) {
      throw notFound(
        "RESPONSE_NOT_FOUND",
        `response ใน mock "${mockId}" ชื่อ`,
        responseId,
        [...responses.keys()],
      );
    }
    this.#overrides.set(mockId, responseId);
  }

  clearOverride(mockId: string): void {
    this.#mock(mockId);
    this.#overrides.delete(mockId);
  }

  resetOverrides(): void {
    this.#overrides.clear();
    this.#preset = undefined;
  }

  applyPreset(name: string): void {
    this.#overrides = new Map(Object.entries(this.#presetOf(name)));
    this.#preset = name;
  }

  readState(name: string): StateItem[] {
    return structuredClone(this.#store(name).list());
  }

  writeState(name: string, items: unknown): void {
    this.#store(name).replace(items);
  }

  resetState(name?: string): void {
    if (name !== undefined) this.#store(name).reset();
    else for (const store of this.#stores.values()) store.reset();
  }

  get stateNames(): string[] {
    return [...this.#stores.keys()];
  }

  #view(request: MockRequest): RequestView {
    const { matchBodyBytes = defaultMatchBodyBytes } = this.project;
    return viewRequest(request, matchBodyBytes);
  }

  #mock(id: string): CompiledMock {
    const mock = this.#byId.get(id);
    if (!mock) {
      throw notFound("MOCK_NOT_FOUND", "mock", id, [...this.#byId.keys()]);
    }
    return mock;
  }

  #store(name: string): StateStore {
    const store = this.#stores.get(name);
    if (!store) {
      throw notFound("STATE_NOT_FOUND", "store", name, [
        ...this.#stores.keys(),
      ]);
    }
    return store;
  }

  #presetOf(name: string): Record<string, string> {
    const { presets = {} } = this.project;
    if (!Object.hasOwn(presets, name)) {
      throw notFound("PRESET_NOT_FOUND", "preset", name, Object.keys(presets));
    }
    return presets[name] as Record<string, string>;
  }

  #choose(request: RequestView): {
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
          mock.state === undefined ? undefined : this.#stores.get(mock.state),
      };
      const match = this.#pick(chosen, context);
      return { match, chosen, context };
    }
    return {
      match: { outcome: "no-mock", params: {}, tried: [] },
      context: { ...base, params: {}, store: undefined },
    };
  }

  #pick({ mock, matchers }: CompiledMock, context: RenderContext): MatchResult {
    const { params } = context;
    const found = { mock: mock.id, params };
    const override = this.#overrides.get(mock.id);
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
    open: (store: StateStore) => StateStore,
  ): Reply {
    const { match, chosen, context } = this.#choose(request);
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
