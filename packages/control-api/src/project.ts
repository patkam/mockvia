import type { LocalServer, MockEngine } from "@mockvia/engine";
import type { Diagnostic } from "@mockvia/schema";

export type ControlChange =
  "overrides" | "state" | "coverage" | "drift" | "sessions";

export interface ControlledProject {
  readonly engine: MockEngine;
  readonly mockServer: Pick<LocalServer, "url" | "port">;
  readonly version: string;
  problems(): readonly Diagnostic[];
  onChange?(change: ControlChange): void;
}
