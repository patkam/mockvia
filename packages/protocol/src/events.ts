import type { LogEvent } from "@mockvia/engine";

export interface DriftNews {
  outdated: number;
}

export type EngineEvent =
  | { type: "projectChanged"; path: string }
  | { type: "stateChanged"; path: string }
  | { type: "coverageChanged"; path: string }
  | { type: "recordChanged"; path: string }
  | { type: "sessionsChanged"; path: string }
  | { type: "driftChecked"; path: string; news: DriftNews | null }
  | { type: "log"; path: string; event: LogEvent };
