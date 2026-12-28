import type { ActivePreset } from "@mockvia/engine";
import type { Proposal, Skipped } from "@mockvia/proxy";
import type {
  Diagnostic,
  MockFile,
  ProjectFile,
  ResourceCollection,
  ResourceSettings,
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

export interface ResourceInfo extends ResourceSettings {
  name: string;
  collections: ResourceCollection[];
}

export type ControlState = ServerState | { problem: string };

export interface RemoteServer {
  url: string;
  version: string;
  folder: string;
  readOnly: boolean;
}

export interface ReadyProject {
  path: string;
  state: "ready";
  project: ProjectFile;
  mocks: MockFile[];
  stores: StoreInfo[];
  resources: ResourceInfo[];
  generated: Record<string, string>;
  overrides: Record<string, string>;
  preset: ActivePreset | null;
  server: ServerState | null;
  control: ControlState | null;
  recording: boolean;
  remote?: RemoteServer;
  warnings: Diagnostic[];
  problems: Diagnostic[];
}

export type RemoteTrouble =
  "notConnected" | "unreachable" | "unauthorized" | "notMockvia";

export interface BrokenProject {
  path: string;
  state: "missing" | "noConfig" | "invalid" | RemoteTrouble;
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

export interface ReloadedRemote {
  mocks: number;
  commit: string | null;
}

export interface TriedUrl {
  matched: boolean;
  params: Record<string, string>;
}
