import {
  type ActivePreset,
  MockSession,
  type SessionContent,
} from "./session.js";

export const mostSessions = 500;
export const sessionLifeMs = 30 * 60 * 1000;

export interface SessionInfo {
  name: string;
  startedAt: string;
  lastUsedAt: string;
  overrides: Record<string, string>;
  activePreset: ActivePreset | null;
  state: Record<string, number>;
}

interface KeptSession {
  session: MockSession;
  startedAt: number;
  lastUsedAt: number;
}

export class Sessions {
  readonly #kept = new Map<string, KeptSession>();
  #content: SessionContent;

  constructor(content: SessionContent) {
    this.#content = content;
  }

  load(content: SessionContent): void {
    this.#content = content;
    this.#dropUnused();
    for (const { session } of this.#kept.values()) session.load(content);
  }

  use(name: string): MockSession {
    this.#dropUnused();
    const now = Date.now();
    const { session, startedAt } = this.#kept.get(name) ?? {
      session: new MockSession(this.#content),
      startedAt: now,
    };
    this.#kept.delete(name);
    this.#kept.set(name, { session, startedAt, lastUsedAt: now });
    if (this.#kept.size > mostSessions) {
      const [longestUnused] = this.#kept.keys();
      this.#kept.delete(longestUnused as string);
    }
    return session;
  }

  peek(name: string): MockSession {
    this.#dropUnused();
    return this.#kept.get(name)?.session ?? new MockSession(this.#content);
  }

  list(): SessionInfo[] {
    this.#dropUnused();
    return [...this.#kept]
      .map(([name, { session, startedAt, lastUsedAt }]) => ({
        name,
        startedAt: new Date(startedAt).toISOString(),
        lastUsedAt: new Date(lastUsedAt).toISOString(),
        overrides: session.overrides,
        activePreset: session.activePreset ?? null,
        state: session.stateCounts,
      }))
      .reverse();
  }

  end(name: string): void {
    this.#kept.delete(name);
  }

  endAll(): void {
    this.#kept.clear();
  }

  #dropUnused(): void {
    const oldest = Date.now() - sessionLifeMs;
    for (const [name, { lastUsedAt }] of this.#kept) {
      if (lastUsedAt > oldest) return;
      this.#kept.delete(name);
    }
  }
}
