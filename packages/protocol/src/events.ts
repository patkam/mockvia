import type { LogEvent } from "@mockvia/engine";

export type EngineEvent =
  | { type: "projectChanged"; path: string }
  | { type: "stateChanged"; path: string }
  | { type: "coverageChanged"; path: string }
  | { type: "recordChanged"; path: string }
  | { type: "sessionsChanged"; path: string }
  | { type: "log"; path: string; event: LogEvent };
