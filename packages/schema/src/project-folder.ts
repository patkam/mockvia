import { randomBytes } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { schemaVersion } from "./common.js";
import { type Diagnostic, MockviaError } from "./diagnostics.js";
import type { MockFile } from "./mock-file.js";
import {
  missingResponse,
  type ParsedProject,
  parseMock,
  parseProject,
} from "./parse.js";
import type { ProjectFile } from "./project-file.js";
import { didYouMean } from "./suggest.js";
import { updateYaml, writeYaml } from "./yaml-edit.js";
import { YamlSource } from "./yaml-source.js";

export const projectFileName = "mockvia.yaml";
export const routesFolderName = "routes";

export interface LoadedProject {
  folder: string;
  project: ProjectFile;
  mocks: MockFile[];
  warnings: Diagnostic[];
}

const mostTries = 15;
const retryAfterMs = 20;
const heldByAnother = new Set(["EPERM", "EACCES", "EBUSY"]);

function codeOf(error: unknown): string {
  return (error as NodeJS.ErrnoException).code ?? "";
}

async function readIfExists(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (codeOf(error) === "ENOENT") return undefined;
    throw error;
  }
}

async function moveWhenFree(from: string, to: string): Promise<void> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (tries === mostTries || !heldByAnother.has(codeOf(error))) throw error;
      await sleep(retryAfterMs * tries);
    }
  }
}

async function replaceFile(file: string, text: string): Promise<void> {
  const target = await realpath(file).catch(() => file);
  const written = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(written, text, { flag: "wx" });
    await moveWhenFree(written, target);
  } catch (error) {
    await rm(written, { force: true });
    throw error;
  }
}

async function listRoutes(folder: string): Promise<string[]> {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => !entry.isDirectory() && /\.ya?ml$/i.test(entry.name))
      .map((entry) => join(folder, entry.name))
      .sort();
  } catch (error) {
    if (codeOf(error) === "ENOENT") return [];
    throw error;
  }
}

function checkFileName(file: string, text: string, { id }: MockFile): void {
  const expected = `${id}.yaml`;
  if (basename(file) === expected) return;
  throw new MockviaError([
    new YamlSource(file, text).at(
      ["id"],
      `id "${id}" ไม่ตรงกับชื่อไฟล์ ${basename(file)} ให้เปลี่ยนชื่อไฟล์เป็น ${expected} หรือแก้ id`,
    ),
  ]);
}

async function loadMock(file: string) {
  const text = await readFile(file, "utf8");
  const parsed = parseMock(file, text);
  checkFileName(file, text, parsed.mock);
  return parsed;
}

function brokenPresets(
  { project, source }: ParsedProject,
  mocks: readonly MockFile[],
): Diagnostic[] {
  const byId = new Map(mocks.map((mock) => [mock.id, mock]));
  return Object.entries(project.presets ?? {}).flatMap(([preset, overrides]) =>
    Object.entries(overrides).flatMap(([mockId, response]) => {
      const path = ["presets", preset, mockId];
      const mock = byId.get(mockId);
      if (!mock) {
        const hint = didYouMean(mockId, [...byId.keys()]);
        return [
          source.atKey(
            path,
            `preset "${preset}" ชี้ mock "${mockId}" ที่ไม่มีใน ${routesFolderName}/${hint} ให้แก้ชื่อหรือลบบรรทัดนี้`,
          ),
        ];
      }
      return Object.hasOwn(mock.responses, response)
        ? []
        : [
            source.at(
              path,
              `preset "${preset}": ${missingResponse(response, mock)}`,
            ),
          ];
    }),
  );
}

export async function loadProject(folder: string): Promise<LoadedProject> {
  const file = join(folder, projectFileName);
  const text = await readIfExists(file);
  if (text === undefined) {
    throw new MockviaError([
      {
        file,
        message: `ไม่พบไฟล์นี้ ให้เลือกโฟลเดอร์ที่มี ${projectFileName} หรือสร้าง project ใหม่`,
      },
    ]);
  }

  const errors: Diagnostic[] = [];
  const collect = (error: unknown): undefined => {
    if (!(error instanceof MockviaError)) throw error;
    errors.push(...error.diagnostics);
  };

  let parsed: ParsedProject | undefined;
  try {
    parsed = parseProject(file, text);
  } catch (error) {
    collect(error);
  }
  const files = await listRoutes(join(folder, routesFolderName));
  const loaded = await Promise.all(
    files.map((route) => loadMock(route).catch(collect)),
  );
  const routes = loaded.filter((route) => route !== undefined);
  const mocks = routes.map(({ mock }) => mock);
  if (parsed && errors.length === 0) {
    errors.push(...brokenPresets(parsed, mocks));
  }
  if (!parsed || errors.length > 0) throw new MockviaError(errors);

  return {
    folder,
    project: parsed.project,
    mocks,
    warnings: routes.flatMap(({ warnings }) => warnings),
  };
}

async function save(
  file: string,
  value: ProjectFile | MockFile,
  check: (file: string, text: string) => unknown,
): Promise<void> {
  const current = await readIfExists(file);
  if (current !== undefined) new YamlSource(file, current);
  const text =
    current === undefined
      ? writeYaml({ schemaVersion, ...value })
      : updateYaml(current, value);
  check(file, text);
  if (text === current) return;
  await mkdir(dirname(file), { recursive: true });
  await replaceFile(file, text);
}

export function saveProject(
  folder: string,
  project: ProjectFile,
): Promise<void> {
  return save(join(folder, projectFileName), project, parseProject);
}

export function saveMock(folder: string, mock: MockFile): Promise<void> {
  const file = join(folder, routesFolderName, `${basename(mock.id)}.yaml`);
  return save(file, mock, parseMock);
}
