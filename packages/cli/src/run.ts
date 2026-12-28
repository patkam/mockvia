import { ControlError } from "@mockvia/control-client";
import { MockviaError } from "@mockvia/schema";
import { type Command, exitCodes, type Terminal } from "./command.js";
import { health, override, presetApply, reset, stateReset } from "./control.js";
import { drift } from "./drift.js";
import { importMocks } from "./import.js";
import { match } from "./match.js";
import { mcp } from "./mcp.js";
import { placeOf } from "./problems.js";
import { serve } from "./serve.js";

export const commands: Readonly<Record<string, Command>> = {
  serve,
  health,
  override,
  "preset apply": presetApply,
  reset,
  match,
  "state reset": stateReset,
  import: importMocks,
  drift,
  mcp,
};

const widest = Math.max(...Object.keys(commands).map(({ length }) => length));

const help = `ใช้งาน: mockvia <คำสั่ง>

คำสั่งที่มี:
${Object.entries(commands)
  .map(([name, { summary }]) => `  ${name.padEnd(widest)}   ${summary}`)
  .join("\n")}

ดูวิธีใช้ของแต่ละคำสั่ง: mockvia <คำสั่ง> --help`;

const isHelp = (arg: string | undefined) => arg === "--help" || arg === "-h";

function findCommand(args: readonly string[]) {
  for (const words of [2, 1]) {
    const name = args.slice(0, words).join(" ");
    const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
    if (command) return { command, rest: args.slice(words) };
  }
  return undefined;
}

function tell(error: unknown, { printError }: Terminal): void {
  const { message } = error as Error;
  const problems =
    error instanceof MockviaError
      ? error.diagnostics
      : error instanceof ControlError
        ? error.problems
        : [];
  if (problems.length === 0) printError(message);
  for (const problem of problems) printError(placeOf(problem));
}

export async function run(
  args: readonly string[],
  terminal: Terminal,
): Promise<number> {
  const [first] = args;
  if (first === undefined || isHelp(first)) {
    terminal.print(help);
    return exitCodes.fine;
  }
  const found = findCommand(args);
  if (!found) {
    const name = args.filter((arg) => !arg.startsWith("-")).join(" ");
    terminal.printError(`ไม่มีคำสั่ง "${name}"\n\n${help}`);
    return exitCodes.failed;
  }
  const { command, rest } = found;
  if (rest.some(isHelp)) {
    terminal.print(command.help);
    return exitCodes.fine;
  }
  try {
    return await command.run(rest, terminal);
  } catch (error) {
    tell(error, terminal);
    return exitCodes.failed;
  }
}
