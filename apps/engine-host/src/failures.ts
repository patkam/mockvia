import { EngineError } from "@mockvia/engine";
import { failureCodes, HostError, type RpcFailure } from "@mockvia/protocol";
import { MockviaError } from "@mockvia/schema";
import { ZodError } from "zod";

function toHostError(error: unknown): HostError {
  if (error instanceof HostError) return error;
  if (error instanceof MockviaError) {
    return new HostError("problems", error.message, error.diagnostics);
  }
  if (error instanceof EngineError) {
    return new HostError("refused", error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  const invalid = error instanceof ZodError || error instanceof SyntaxError;
  return new HostError(invalid ? "invalidRequest" : "internal", message);
}

export function toFailure(error: unknown): RpcFailure {
  const { reason, message, problems } = toHostError(error);
  return {
    code: failureCodes[reason],
    message,
    data: { reason, problems: [...problems] },
  };
}
