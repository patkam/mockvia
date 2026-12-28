import type { Readable, Writable } from "node:stream";
import { type ParseArgsOptionsConfig, parseArgs } from "node:util";
import { MockviaError } from "@mockvia/schema";

export interface Terminal {
  folder: string;
  env: Readonly<Record<string, string | undefined>>;
  input: Readable;
  output: Writable;
  print(line: string): void;
  printError(line: string): void;
  untilStopped(): Promise<void>;
}

export const exitCodes = { fine: 0, negative: 1, failed: 2 } as const;

export interface Command {
  summary: string;
  help: string;
  run(args: readonly string[], terminal: Terminal): Promise<number>;
}

export function refuse(message: string): MockviaError {
  return new MockviaError([{ file: "", message }]);
}

export function readArgs<Options extends ParseArgsOptionsConfig>(
  args: readonly string[],
  help: string,
  {
    least = 0,
    most,
    options,
  }: { least?: number; most: number; options: Options },
) {
  const parse = () =>
    parseArgs({ args: [...args], allowPositionals: true, options });
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse();
  } catch {
    throw refuse(`ตัวเลือกไม่ถูกต้อง\n\n${help}`);
  }
  const { length } = parsed.positionals;
  if (length < least) throw refuse(`ใส่ค่าไม่ครบ\n\n${help}`);
  if (length > most) throw refuse(`ใส่ค่าเกินมา\n\n${help}`);
  return parsed;
}
