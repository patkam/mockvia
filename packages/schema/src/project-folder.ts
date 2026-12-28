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
import { withVersion } from "./conditions.js";
import { type Diagnostic, MockviaError } from "./diagnostics.js";
import type { MockFile } from "./mock-file.js";
import {
  missingResponse,
  type ParsedMock,
  type ParsedProject,
  parseMock,
  parseProject,
} from "./parse.js";
import type { ProjectFile } from "./project-file.js";
import {
  defaultStateKey,
  defaultStateLimit,
  type StateItem,
  type StateRules,
  stateItemsProblems,
} from "./state-items.js";
import { didYouMean } from "./suggest.js";
import { updateYaml, writeYaml } from "./yaml-edit.js";
import { YamlSource } from "./yaml-source.js";

export const projectFileName = "mockvia.yaml";
export const routesFolderName = "routes";
export const stateFolderName = "state";

export interface StateStoreFile extends StateRules {
  name: string;
  seed: StateItem[];
}

export interface LoadedProject {
  folder: string;
  project: ProjectFile;
  mocks: MockFile[];
  stores: StateStoreFile[];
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

async function listFiles(folder: string, name: RegExp): Promise<string[]> {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => !entry.isDirectory() && name.test(entry.name))
      .map((entry) => join(folder, entry.name))
      .sort();
  } catch (error) {
    if (codeOf(error) === "ENOENT") return [];
    throw error;
  }
}

function checkFileName(file: string, { source, mock }: ParsedMock): void {
  const { id } = mock;
  const expected = `${id}.yaml`;
  if (basename(file) === expected) return;
  throw new MockviaError([
    source.at(
      ["id"],
      `id "${id}" ไม่ตรงกับชื่อไฟล์ ${basename(file)} ให้เปลี่ยนชื่อไฟล์เป็น ${expected} หรือแก้ id`,
    ),
  ]);
}

function textPosition(text: string, error: unknown) {
  const offset = /position (\d+)/.exec((error as Error).message)?.[1];
  if (offset === undefined) return {};
  const before = text.slice(0, Number(offset)).split("\n");
  return { line: before.length, column: (before.at(-1) ?? "").length + 1 };
}

function sourceOf(file: string, json: string): YamlSource | undefined {
  try {
    return new YamlSource(file, json);
  } catch {
    return undefined;
  }
}

function parseSeed(file: string, text: string, rules: StateRules): StateItem[] {
  let items: unknown;
  try {
    items = JSON.parse(text);
  } catch (error) {
    throw new MockviaError([
      {
        file,
        ...textPosition(text, error),
        message: `JSON ผิดรูปแบบ: ${(error as Error).message}`,
      },
    ]);
  }
  const problems = stateItemsProblems(items, rules);
  if (problems.length > 0) {
    const source = sourceOf(file, text);
    throw new MockviaError(
      problems.map(
        ({ path, message }) => source?.at(path, message) ?? { file, message },
      ),
    );
  }
  return items as StateItem[];
}

async function loadStore(
  file: string,
  name: string,
  { state = {} }: ProjectFile,
): Promise<StateStoreFile> {
  const settings = Object.hasOwn(state, name) ? state[name] : undefined;
  const { key = defaultStateKey, limit = defaultStateLimit } = settings ?? {};
  const text = await readIfExists(file);
  const seed = text === undefined ? [] : parseSeed(file, text, { key, limit });
  return { name, key, limit, seed };
}

function missingStore(
  { source, mock }: LoadedMock,
  names: readonly string[],
): Diagnostic[] {
  const { state } = mock;
  if (state === undefined || names.includes(state)) return [];
  return [
    source.at(
      ["state"],
      `ไม่มี store "${state}"${didYouMean(state, names)} ให้สร้างไฟล์ ${stateFolderName}/${state}.json หรือเพิ่มใน state ของ ${projectFileName}`,
    ),
  ];
}

interface LoadedMock extends ParsedMock {
  file: string;
}

async function loadMock(file: string): Promise<LoadedMock> {
  const text = await readFile(file, "utf8");
  const parsed = parseMock(file, text);
  checkFileName(file, parsed);
  return { ...parsed, file };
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

export async function readProjectFile(
  folder: string,
): Promise<ProjectFile | undefined> {
  const file = join(folder, projectFileName);
  const text = await readIfExists(file);
  return text === undefined ? undefined : parseProject(file, text).project;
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
  const files = await listFiles(join(folder, routesFolderName), /\.ya?ml$/i);
  const loaded = await Promise.allSettled(files.map(loadMock));
  const routes = loaded.flatMap(
    (route) =>
      (route.status === "fulfilled" ? route.value : collect(route.reason)) ??
      [],
  );
  const mocks = routes
    .map(({ mock }) => mock)
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
  const stores: StateStoreFile[] = [];
  if (parsed) {
    const { project } = parsed;
    const seeds = await listFiles(join(folder, stateFolderName), /\.json$/i);
    const names = new Set([
      ...Object.keys(project.state ?? {}),
      ...seeds.map((seed) => basename(seed).slice(0, -".json".length)),
    ]);
    for (const name of [...names].sort()) {
      const seed = join(folder, stateFolderName, `${name}.json`);
      const store = await loadStore(seed, name, project).catch(collect);
      if (store) stores.push(store);
    }
    errors.push(...routes.flatMap((route) => missingStore(route, [...names])));
    if (errors.length === 0) errors.push(...brokenPresets(parsed, mocks));
  }
  if (!parsed || errors.length > 0) throw new MockviaError(errors);

  return {
    folder,
    project: parsed.project,
    mocks,
    stores,
    warnings: routes.flatMap(({ warnings }) => warnings),
  };
}

async function save(
  file: string,
  value: ProjectFile | MockFile,
  check: (file: string, text: string) => unknown,
  from = file,
): Promise<void> {
  const current = await readIfExists(from);
  if (current !== undefined) new YamlSource(from, current);
  const text =
    current === undefined
      ? writeYaml({ schemaVersion, ...value })
      : updateYaml(current, value);
  check(file, text);
  if (text === current && from === file) return;
  await mkdir(dirname(file), { recursive: true });
  await replaceFile(file, text);
  if (from !== file) await rm(from, { force: true });
}

export function saveProject(
  folder: string,
  project: ProjectFile,
): Promise<void> {
  return save(join(folder, projectFileName), project, parseProject);
}

function mockPath(folder: string, id: string): string {
  return join(folder, routesFolderName, `${basename(id)}.yaml`);
}

export function saveMock(
  folder: string,
  mock: MockFile,
  previousId = mock.id,
): Promise<void> {
  return save(
    mockPath(folder, mock.id),
    withVersion(mock),
    parseMock,
    mockPath(folder, previousId),
  );
}

export async function deleteMock(folder: string, id: string): Promise<void> {
  await rm(mockPath(folder, id));
}

function seedPath(folder: string, store: string): string {
  return join(folder, stateFolderName, `${basename(store)}.json`);
}

export async function saveSeed(
  folder: string,
  { name, seed, key, limit }: StateStoreFile,
): Promise<void> {
  const file = seedPath(folder, name);
  const text = `${JSON.stringify(seed, undefined, 2)}\n`;
  parseSeed(file, text, { key, limit });
  await mkdir(dirname(file), { recursive: true });
  await replaceFile(file, text);
}

export async function deleteSeed(folder: string, store: string): Promise<void> {
  await rm(seedPath(folder, store), { force: true });
}
