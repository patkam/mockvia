import type { LocalServer, MockEngine } from "@mockvia/engine";
import type { Diagnostic } from "@mockvia/schema";

export type ControlChange =
  "overrides" | "state" | "coverage" | "drift" | "sessions";

export interface Reloaded {
  warnings: readonly Diagnostic[];
  commit?: string;
}

export interface ControlledProject {
  readonly engine: MockEngine;
  readonly mockServer: Pick<LocalServer, "url" | "port" | "host">;
  readonly publicUrl?: string | undefined;
  readonly version: string;
  problems(): readonly Diagnostic[];
  reload(): Promise<Reloaded>;
  onChange?(change: ControlChange): void;
}
