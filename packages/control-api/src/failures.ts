import type { ControlErrorCode, ErrorAnswer } from "@mockvia/control-client";
import { EngineError } from "@mockvia/engine";
import { MockviaError } from "@mockvia/schema";
import type { FastifyError } from "fastify";
import { z } from "zod";

export const statuses: Readonly<Record<ControlErrorCode, number>> = {
  ROUTE_NOT_FOUND: 404,
  RESPONSE_NOT_FOUND: 404,
  PRESET_NOT_FOUND: 404,
  STATE_NOT_FOUND: 404,
  CONNECTION_NOT_FOUND: 404,
  ENDPOINT_NOT_FOUND: 404,
  STATE_ITEM_INVALID: 400,
  INVALID_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_ALLOWED: 403,
  READ_ONLY: 403,
  SOURCE_UNAVAILABLE: 502,
  PROJECT_PROBLEM: 422,
  INTERNAL: 500,
};

export interface Failure {
  status: number;
  answer: ErrorAnswer;
}

export function failureOf(
  code: ControlErrorCode,
  message: string,
  details: Partial<ErrorAnswer["error"]> = {},
): Failure {
  return {
    status: statuses[code],
    answer: { error: { code, message, ...details } },
  };
}

function describeIssue(issue: z.core.$ZodIssue): string {
  if (issue.code === "unrecognized_keys") {
    return `ไม่รู้จัก ${issue.keys.join(", ")}`;
  }
  const place = issue.path.join(".");
  return place === "" ? "ต้องส่ง JSON object" : `${place} ${issue.message}`;
}

export function toFailure(error: unknown): Failure {
  if (error instanceof EngineError) {
    const { code, message } = error;
    const known =
      code === "MOCK_NOT_FOUND"
        ? "ROUTE_NOT_FOUND"
        : code in statuses
          ? (code as ControlErrorCode)
          : "INTERNAL";
    return failureOf(known, message);
  }
  if (error instanceof MockviaError) {
    const problems = [...error.diagnostics];
    const message = problems.map((problem) => problem.message).join("\n");
    return failureOf("PROJECT_PROBLEM", message, { problems });
  }
  if (error instanceof z.ZodError) {
    const issues = error.issues.map(describeIssue).join(", ");
    return failureOf("INVALID_REQUEST", `ข้อมูลที่ส่งมาไม่ถูกต้อง: ${issues}`);
  }
  if (error instanceof SyntaxError) {
    return failureOf("INVALID_REQUEST", "body ต้องเป็น JSON");
  }
  const { statusCode = 500, message } = error as FastifyError;
  return failureOf(statusCode < 500 ? "INVALID_REQUEST" : "INTERNAL", message);
}
