import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { fillVariables, variablesIn } from "@mockvia/schema";

const envFileName = ".env";
const sharedPrefix = "MOCKVIA_";

export type Env = Readonly<Record<string, string | undefined>>;

async function readText(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

export async function readEnv(folder: string): Promise<Env> {
  const shared = Object.entries(process.env).filter(([name]) =>
    name.startsWith(sharedPrefix),
  );
  return {
    ...parseEnv(await readText(join(folder, envFileName))),
    ...Object.fromEntries(shared),
  };
}

export function missingVariables(
  headers: Readonly<Record<string, string>>,
  env: Env,
): string[] {
  const names = Object.values(headers).flatMap(variablesIn);
  return [...new Set(names)].filter((name) => !env[name]);
}

export function fillHeaders(
  headers: Readonly<Record<string, string>>,
  env: Env,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      fillVariables(value, env),
    ]),
  );
}

export async function headersToSend(
  folder: string,
  headers: Readonly<Record<string, string>> = {},
): Promise<{ headers: Record<string, string>; missing: string[] }> {
  const env = await readEnv(folder);
  return {
    headers: fillHeaders(headers, env),
    missing: missingVariables(headers, env),
  };
}

export function variableFor(header: string): string {
  return `${sharedPrefix}${header.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
}

function writeLine(name: string, value: string): string | undefined {
  return ["'", '"', "`"]
    .map((quote) => `${name}=${quote}${value}${quote}`)
    .find((line) => parseEnv(line)[name] === value);
}

function withLine(text: string, line: string): string {
  const end = text === "" || text.endsWith("\n") ? "" : "\n";
  return `${text}${end}${line}\n`;
}

async function ignoreEnvFile(folder: string): Promise<void> {
  const file = join(folder, ".gitignore");
  const text = await readText(file);
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  if (lines.includes(envFileName) || lines.includes(`/${envFileName}`)) return;
  await writeFile(file, withLine(text, envFileName));
}

export async function saveVariable(
  folder: string,
  name: string,
  value: string,
): Promise<boolean> {
  const line = writeLine(name, value);
  if (line === undefined) return false;
  await ignoreEnvFile(folder);
  const file = join(folder, envFileName);
  const text = await readText(file);
  const old = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=.*$`, "gm");
  const kept = text.replace(old, "").replace(/^\n+/, "");
  await writeFile(file, withLine(kept, line), { mode: 0o600 });
  await chmod(file, 0o600);
  return true;
}
