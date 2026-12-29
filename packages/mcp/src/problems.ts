import { isAbsolute, relative } from "node:path";
import { ControlError } from "@mockvia/control-client";
import { HostError } from "@mockvia/protocol";
import {
  type Diagnostic,
  didYouMean,
  type MockFile,
  MockviaError,
} from "@mockvia/schema";

export function placeOf(
  { file, line, message }: Diagnostic,
  folder: string,
): string {
  const name = isAbsolute(file)
    ? relative(folder, file).replaceAll("\\", "/")
    : file;
  const place = [name, line].filter(Boolean).join(":");
  return place === "" ? message : `${place} ${message}`;
}

export function messageOf(error: unknown, folder: string): string {
  if (error instanceof MockviaError) {
    return error.diagnostics
      .map((problem) => placeOf(problem, folder))
      .join("\n");
  }
  const { message } = error as Error;
  if (!(error instanceof ControlError)) return message;
  const problems = error.problems.map((problem) => placeOf(problem, folder));
  return problems.length > 0 ? problems.join("\n") : message;
}

export function refuse(message: string): HostError {
  return new HostError("refused", message);
}

export function mockIn(mocks: readonly MockFile[], id: string): MockFile {
  const mock = mocks.find((other) => other.id === id);
  if (mock) return mock;
  const known = mocks.map((other) => other.id);
  throw refuse(
    `ไม่มี mock "${id}"${didYouMean(id, known)} ดูทั้งหมดได้ด้วย list_mocks`,
  );
}
