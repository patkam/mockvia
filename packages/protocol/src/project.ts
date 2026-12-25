import type { ActivePreset } from "@mockvia/engine";
import type { Proposal, Skipped } from "@mockvia/proxy";
import type {
  Diagnostic,
  MockFile,
  ProjectFile,
  StateItem,
  StateRules,
} from "@mockvia/schema";

export interface ServerState {
  url: string;
  port: number;
}

export interface StoreInfo extends StateRules {
  name: string;
  seed: StateItem[];
}

export type ControlState = ServerState | { problem: string };

export interface ReadyProject {
  path: string;
  state: "ready";
  project: ProjectFile;
  mocks: MockFile[];
  stores: StoreInfo[];
  overrides: Record<string, string>;
  preset: ActivePreset | null;
  server: ServerState | null;
  control: ControlState | null;
  recording: boolean;
  warnings: Diagnostic[];
  problems: Diagnostic[];
}

export interface BrokenProject {
  path: string;
  state: "missing" | "noConfig" | "invalid";
  problems: Diagnostic[];
}

export type OpenedProject = ReadyProject | BrokenProject;

export interface SavedMock {
  changedPresets: string[];
}

export interface Recorded extends Proposal {
  skipped: Skipped[];
  missingVariables: string[];
}

export interface SavedRecords {
  saved: string[];
}

export interface TriedUrl {
  matched: boolean;
  params: Record<string, string>;
}
