import type { Against, ResponseDrift } from "@mockvia/drift";
import type {
  ActivePreset,
  CoverageReport,
  LogEntry,
  MatchResult,
  SessionInfo,
} from "@mockvia/engine";
import type { Diagnostic, MockFile, StateItem } from "@mockvia/schema";

export type {
  ActivePreset,
  Against,
  CoverageReport,
  Diagnostic,
  LogEntry,
  MatchResult,
  MockFile,
  ResponseDrift,
  SessionInfo,
  StateItem,
};

export interface Health {
  status: "ok";
  version: string;
  project: string;
  folder: string;
  url: string;
  port: number;
  controlPort: number;
  readOnly: boolean;
  problems: Diagnostic[];
}

export interface ReloadAnswer {
  mocks: number;
  commit: string | null;
  warnings: Diagnostic[];
}

export interface Route extends MockFile {
  override: string | null;
}

export interface Preset {
  name: string;
  overrides: Record<string, string>;
}

export interface RoutesAnswer {
  routes: Route[];
  presets: Preset[];
  activePreset: ActivePreset | null;
}

export interface OverridesAnswer {
  overrides: Record<string, string>;
  activePreset: ActivePreset | null;
}

export interface LogFilter {
  after?: number;
  route?: string;
}

export interface LogAnswer {
  entries: LogEntry[];
  lastId: number;
  logId: string;
}

export interface SampleRequest {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface MatchAnswer extends MatchResult {
  forwarded: boolean;
}

export interface StateAnswer {
  name: string;
  items: StateItem[];
}

export interface SessionsAnswer {
  sessions: SessionInfo[];
}

export interface DriftRequest {
  against?: Against;
  route?: string;
}

export interface DriftAnswer {
  drifts: ResponseDrift[];
}

export type ControlErrorCode =
  | "ROUTE_NOT_FOUND"
  | "RESPONSE_NOT_FOUND"
  | "PRESET_NOT_FOUND"
  | "STATE_NOT_FOUND"
  | "STATE_ITEM_INVALID"
  | "ENDPOINT_NOT_FOUND"
  | "INVALID_REQUEST"
  | "PROJECT_PROBLEM"
  | "NOT_ALLOWED"
  | "UNAUTHORIZED"
  | "READ_ONLY"
  | "SOURCE_UNAVAILABLE"
  | "INTERNAL";

export interface ErrorAnswer {
  error: {
    code: ControlErrorCode;
    message: string;
    problems?: Diagnostic[];
  };
}
