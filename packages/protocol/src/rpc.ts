import type { Diagnostic } from "@mockvia/schema";
import type { EngineEvent } from "./events.js";

export interface RpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: unknown;
}

export type FailureReason =
  | "problems"
  | "refused"
  | "fileChanged"
  | "invalidRequest"
  | "disconnected"
  | "internal";

export interface RpcFailure {
  code: number;
  message: string;
  data: { reason: FailureReason; problems: Diagnostic[] };
}

export type RpcResponse =
  | { jsonrpc: "2.0"; id: number | null; result: unknown }
  | { jsonrpc: "2.0"; id: number | null; error: RpcFailure };

export interface RpcNotification {
  jsonrpc: "2.0";
  method: "event";
  params: EngineEvent;
}

export const failureCodes: Readonly<Record<FailureReason, number>> = {
  internal: -32603,
  invalidRequest: -32600,
  problems: -32000,
  refused: -32001,
  fileChanged: -32002,
  disconnected: -32003,
};

export class HostError extends Error {
  readonly reason: FailureReason;
  readonly problems: readonly Diagnostic[];

  constructor(
    reason: FailureReason,
    message: string,
    problems: readonly Diagnostic[] = [],
  ) {
    super(message);
    this.name = "HostError";
    this.reason = reason;
    this.problems = problems;
  }
}
