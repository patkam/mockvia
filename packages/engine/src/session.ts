import type { StateItem } from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { Coverage, type CoverageReport } from "./coverage.js";
import type { MatchResult } from "./engine.js";
import { notFound } from "./not-found.js";
import { Resource, type ResourceStore } from "./resource.js";
import { StateStore } from "./state-store.js";

export interface ActivePreset {
  name: string;
  modified: boolean;
}

export interface SessionContent {
  loaded: LoadedProject;
  mocks: ReadonlyMap<string, { responses: ReadonlyMap<string, unknown> }>;
}

export class MockSession {
  readonly #coverage = new Coverage();
  #content: SessionContent;
  readonly #resourceChanged: ((name: string) => void) | undefined;
  #stores = new Map<string, StateStore>();
  #resources = new Map<string, Resource>();
  #overrides = new Map<string, string>();
  #preset: string | undefined;

  constructor(
    content: SessionContent,
    resourceChanged?: (name: string) => void,
  ) {
    this.#resourceChanged = resourceChanged;
    this.#content = content;
    this.load(content);
  }

  get coverage(): CoverageReport {
    return this.#coverage.report(this.#content.loaded.mocks);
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

  get stateNames(): string[] {
    return [...this.#allStores.keys()];
  }

  get stateCounts(): Record<string, number> {
    return Object.fromEntries(
      [...this.#allStores].map(([name, { count }]) => [name, count]),
    );
  }

  get #allStores(): Map<string, ResourceStore> {
    const inResources = [...this.#resources.values()].flatMap(({ stores }) =>
      [...stores.values()].map((store) => [store.name, store] as const),
    );
    return new Map([...this.#stores, ...inResources]);
  }

  load(content: SessionContent): void {
    this.#content = content;
    const { mocks, loaded } = content;
    this.#overrides = new Map(
      [...this.#overrides].filter(([mock, response]) =>
        mocks.get(mock)?.responses.has(response),
      ),
    );
    if (
      this.#preset !== undefined &&
      !Object.hasOwn(loaded.project.presets ?? {}, this.#preset)
    ) {
      this.#preset = undefined;
    }
    this.#stores = new Map(
      loaded.stores.map((file) => {
        const current = this.#stores.get(file.name);
        return [
          file.name,
          current?.startsLike(file) ? current : new StateStore(file),
        ];
      }),
    );
    const changed = this.#resourceChanged;
    this.#resources = new Map(
      loaded.resources.map((file) => {
        const { name } = file;
        const before = this.#resources.get(name);
        return [
          name,
          Resource.open(file, before, changed && (() => changed(name))),
        ];
      }),
    );
  }

  resourceOf(name: string): Resource {
    const resource = this.#resources.get(name);
    if (!resource) {
      const names = [...this.#resources.keys()];
      throw notFound("STATE_NOT_FOUND", "resource", name, names);
    }
    return resource;
  }

  count(match: MatchResult): void {
    this.#coverage.count(match);
  }

  startCoverage(): void {
    this.#coverage.start();
  }

  overrideOf(mockId: string): string | undefined {
    return this.#overrides.get(mockId);
  }

  requireMock(mockId: string): ReadonlyMap<string, unknown> {
    const { mocks } = this.#content;
    const mock = mocks.get(mockId);
    if (!mock) {
      throw notFound("MOCK_NOT_FOUND", "mock", mockId, [...mocks.keys()]);
    }
    return mock.responses;
  }

  setOverride(mockId: string, responseId: string): void {
    const responses = this.requireMock(mockId);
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
    this.requireMock(mockId);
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

  storeOf(name: string): StateStore | undefined {
    return this.#stores.get(name);
  }

  readState(name: string): StateItem[] {
    return structuredClone(this.#requireStore(name).list());
  }

  writeState(name: string, items: unknown): void {
    this.#requireStore(name).replace(items);
  }

  resetState(name?: string): void {
    if (name === undefined) {
      for (const store of this.#stores.values()) store.reset();
      for (const resource of this.#resources.values()) resource.reset();
    } else {
      this.#resetOne(name);
    }
  }

  #resetOne(name: string): void {
    const resource = this.#resources.get(name);
    if (resource) {
      resource.reset();
      return;
    }
    const store = this.#requireStore(name);
    const isKept = [...this.#resources.values()].some(
      ({ isKept, stores }) => isKept && [...stores.values()].includes(store),
    );
    if (!isKept) store.reset();
  }

  #requireStore(name: string): ResourceStore {
    const store = this.#allStores.get(name);
    if (!store) {
      throw notFound("STATE_NOT_FOUND", "store", name, this.stateNames);
    }
    return store;
  }

  #presetOf(name: string): Record<string, string> {
    const { presets = {} } = this.#content.loaded.project;
    if (!Object.hasOwn(presets, name)) {
      throw notFound("PRESET_NOT_FOUND", "preset", name, Object.keys(presets));
    }
    return presets[name] as Record<string, string>;
  }
}
