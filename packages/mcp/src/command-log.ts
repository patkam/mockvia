import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const ownFolder = ".mockvia";
export const logFolder = "mcp-log";
const longestResult = 500;

export interface CommandRecord {
  startedAt: Date;
  tool: string;
  arguments: unknown;
  ok: boolean;
  result: string;
  durationMs: number;
}

function dayOf(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

async function makeFolder(path: string): Promise<void> {
  await mkdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
}

export async function writeCommand(
  folder: string,
  { startedAt, result, durationMs, ...command }: CommandRecord,
): Promise<void> {
  const own = join(folder, ownFolder);
  await makeFolder(own);
  await writeFile(join(own, ".gitignore"), "*\n");
  await makeFolder(join(own, logFolder));
  const line = {
    time: startedAt.toISOString(),
    ...command,
    result:
      result.length > longestResult
        ? `${result.slice(0, longestResult)}…`
        : result,
    durationMs: Math.round(durationMs),
  };
  await appendFile(
    join(own, logFolder, `${dayOf(startedAt)}.jsonl`),
    `${JSON.stringify(line)}\n`,
  );
}
