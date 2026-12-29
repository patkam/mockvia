import type { MockFile } from "@mockvia/schema";
import type { MatchResult } from "./engine.js";

export interface WireUse {
  matcher: string | null;
  when?: "connect";
  response: string;
  count: number;
}

export interface OverrideUse {
  response: string;
  count: number;
}

export interface MockCoverage {
  mock: string;
  method: MockFile["method"];
  url: MockFile["url"];
  graphql?: MockFile["graphql"];
  websocket?: MockFile["websocket"];
  wires: WireUse[];
  overrides: OverrideUse[];
}

export interface CoverageReport {
  startedAt: string;
  mocks: MockCoverage[];
}

type Way = "matcher" | "connect" | "default" | "override";

const keyOf = (
  mock: string,
  way: Way,
  matcher: string | null,
  response: string,
) => JSON.stringify([mock, way, matcher, response]);

export class Coverage {
  #startedAt = new Date().toISOString();
  readonly #counts = new Map<string, number>();

  start(): void {
    this.#startedAt = new Date().toISOString();
    this.#counts.clear();
  }

  count({ outcome, websocket, mock, matcher, response }: MatchResult): void {
    if (response === undefined) return;
    const key = keyOf(
      mock as string,
      outcome === "default" && websocket === "connect"
        ? "connect"
        : (outcome as Way),
      matcher ?? null,
      response,
    );
    this.#counts.set(key, (this.#counts.get(key) ?? 0) + 1);
  }

  report(mocks: readonly MockFile[]): CoverageReport {
    return {
      startedAt: this.#startedAt,
      mocks: mocks.map((mock) => this.#coverageOf(mock)),
    };
  }

  #coverageOf({
    id,
    method,
    url,
    graphql,
    websocket,
    matchers = [],
    default: fallback,
    responses,
  }: MockFile): MockCoverage {
    const countOf = (way: Way, matcher: string | null, response: string) =>
      this.#counts.get(keyOf(id, way, matcher, response)) ?? 0;
    const wires = matchers.flatMap((matcher): WireUse[] => {
      const { id: name, when, response } = matcher;
      if (response === undefined) return [];
      const count = countOf("matcher", name, response);
      return [{ matcher: name, ...(when && { when }), response, count }];
    });
    if (websocket?.connect !== undefined) {
      const { connect: response } = websocket;
      const count = countOf("connect", null, response);
      wires.push({ matcher: null, when: "connect", response, count });
    }
    if (fallback !== undefined) {
      const count = countOf("default", null, fallback);
      wires.push({ matcher: null, response: fallback, count });
    }
    const overrides = Object.keys(responses)
      .map((response) => ({
        response,
        count: countOf("override", null, response),
      }))
      .filter(({ count }) => count > 0);
    return {
      mock: id,
      method,
      url,
      ...(graphql && { graphql }),
      ...(websocket && { websocket }),
      wires,
      overrides,
    };
  }
}
