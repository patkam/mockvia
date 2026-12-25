import { MockviaError } from "@mockvia/schema";
import { drift, driftHelp } from "./drift.js";

export interface Terminal {
  folder: string;
  print(line: string): void;
  printError(line: string): void;
}

export const exitCodes = { fine: 0, stale: 1, failed: 2 } as const;

const help = `ใช้งาน: mockvia <คำสั่ง>

คำสั่งที่มี:
  drift   ตรวจว่า mock ยังตรงกับ OpenAPI หรือ API จริงหรือไม่

ดูวิธีใช้ของแต่ละคำสั่ง: mockvia drift --help`;

const wantsHelp = (args: readonly string[]) =>
  args.some((arg) => arg === "--help" || arg === "-h");

export async function run(
  [command, ...args]: readonly string[],
  terminal: Terminal,
): Promise<number> {
  try {
    if (command === "drift") {
      if (!wantsHelp(args)) return await drift(args, terminal);
      terminal.print(driftHelp);
      return exitCodes.fine;
    }
    if (command === undefined || wantsHelp([command])) {
      terminal.print(help);
      return exitCodes.fine;
    }
    terminal.printError(`ไม่มีคำสั่ง "${command}"\n\n${help}`);
  } catch (error) {
    if (error instanceof MockviaError) {
      for (const { file, line, message } of error.diagnostics) {
        const place = [file, line].filter(Boolean).join(":");
        terminal.printError(place === "" ? message : `${place} ${message}`);
      }
    } else {
      terminal.printError((error as Error).message);
    }
  }
  return exitCodes.failed;
}
