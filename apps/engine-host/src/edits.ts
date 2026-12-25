import { isAbsolute, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { endpointKey } from "@mockvia/importers";
import {
  HostError,
  type ParamsOf,
  type SavedImport,
  type SavedMock,
} from "@mockvia/protocol";
import { saveVariable, variableFor } from "@mockvia/proxy";
import {
  defaultStateKey,
  defaultStateLimit,
  didYouMean,
  freeId,
  type MockFile,
  MockviaError,
  type ProjectFile,
  type StateItem,
} from "@mockvia/schema";
import {
  deleteMock,
  deleteSeed,
  type LoadedProject,
  projectFileName,
  saveMock,
  saveProject,
  saveSeed,
  stateFolderName,
} from "@mockvia/schema/project-folder";

type Proxy = NonNullable<ProjectFile["proxy"]>;
type Presets = NonNullable<ProjectFile["presets"]>;

function withPresets(project: ProjectFile, presets: Presets): ProjectFile {
  const { presets: _presets, ...rest } = project;
  return Object.keys(presets).length > 0 ? { ...rest, presets } : rest;
}

function presetsAfter(
  presets: Presets,
  previousId: string,
  mock: MockFile | undefined,
): { presets: Presets; changed: string[] } {
  const changed: string[] = [];
  const next = Object.fromEntries(
    Object.entries(presets).map(([name, overrides]) => {
      const response = overrides[previousId];
      if (response === undefined) return [name, overrides];
      const kept = mock && Object.hasOwn(mock.responses, response);
      if (!kept) changed.push(name);
      const targets = Object.entries(overrides).flatMap(([id, target]) => {
        if (id !== previousId) return [[id, target]];
        return kept ? [[mock.id, target]] : [];
      });
      return [name, Object.fromEntries(targets)];
    }),
  );
  return { presets: next, changed };
}

async function followMock(
  { folder, project }: LoadedProject,
  previousId: string,
  mock: MockFile | undefined,
): Promise<string[]> {
  const after = presetsAfter(project.presets ?? {}, previousId, mock);
  await saveProject(folder, withPresets(project, after.presets));
  return after.changed;
}

function checkStore({ stores }: LoadedProject, { id, state }: MockFile): void {
  const names = stores.map(({ name }) => name);
  if (state === undefined || names.includes(state)) return;
  throw new MockviaError([
    {
      file: `${id}.yaml`,
      message: `ไม่มี store "${state}"${didYouMean(state, names)} ให้สร้างไฟล์ ${stateFolderName}/${state}.json หรือเพิ่มใน state ของ ${projectFileName}`,
    },
  ]);
}

export async function editMock(
  loaded: LoadedProject,
  { mock, base }: Pick<ParamsOf<"mock.save">, "mock" | "base">,
): Promise<SavedMock> {
  const { folder, mocks } = loaded;
  const find = (id: string) => mocks.find((other) => other.id === id);
  if (base && !isDeepStrictEqual(find(base.id), base)) {
    throw new HostError("fileChanged", "the mock changed on disk");
  }
  if (mock.id !== base?.id && find(mock.id)) {
    throw new HostError("refused", `มี mock "${mock.id}" แล้ว ใช้ชื่ออื่น`);
  }
  checkStore(loaded, mock);
  await saveMock(folder, mock, base?.id);
  const changedPresets = base ? await followMock(loaded, base.id, mock) : [];
  return { changedPresets };
}

export async function saveImported(
  { folder, project, mocks }: LoadedProject,
  imported: readonly MockFile[],
): Promise<SavedImport> {
  const current = new Map(mocks.map((mock) => [endpointKey(mock), mock]));
  const takenIds = mocks.map(({ id }) => id);
  const saved: SavedImport = { added: [], replaced: [], changedPresets: [] };
  let presets = project.presets ?? {};
  for (const mock of imported) {
    const old = current.get(endpointKey(mock));
    const id = old?.id ?? freeId(mock.id, takenIds);
    const next = { ...mock, id };
    await saveMock(folder, next, old?.id);
    if (!old) {
      takenIds.push(id);
      saved.added.push(id);
      continue;
    }
    saved.replaced.push(id);
    const after = presetsAfter(presets, id, next);
    presets = after.presets;
    saved.changedPresets.push(...after.changed);
  }
  if (saved.changedPresets.length > 0) {
    await saveProject(folder, withPresets(project, presets));
  }
  return { ...saved, changedPresets: [...new Set(saved.changedPresets)] };
}

export async function removeMock(
  loaded: LoadedProject,
  id: string,
): Promise<SavedMock> {
  await deleteMock(loaded.folder, id);
  return { changedPresets: await followMock(loaded, id, undefined) };
}

function sourceInProject(folder: string, source: string): string {
  if (!isAbsolute(source)) return source;
  return relative(folder, source).replaceAll("\\", "/");
}

export async function editProject(
  { folder, project }: LoadedProject,
  changes: ParamsOf<"project.update">["changes"],
): Promise<void> {
  const { openapi, ...others } = changes;
  const { openapi: current, ...rest } = { ...project, ...others };
  const source = openapi === undefined ? current : openapi;
  await saveProject(folder, {
    ...rest,
    ...(source && { openapi: sourceInProject(folder, source) }),
  });
}

export function noTarget(): HostError {
  return new HostError("refused", "ให้ใส่ URL ของ API จริงก่อน");
}

function proxyOf({ project }: LoadedProject): Proxy {
  if (!project.proxy) throw noTarget();
  return project.proxy;
}

async function saveProxy(
  { folder, project }: LoadedProject,
  { target, headers = {}, record = [] }: Proxy,
): Promise<void> {
  await saveProject(folder, {
    ...project,
    proxy: {
      target,
      ...(Object.keys(headers).length > 0 && { headers }),
      ...(record.length > 0 && { record }),
    },
  });
}

export async function editProxy(
  loaded: LoadedProject,
  { target, record }: ParamsOf<"proxy.save">["changes"],
): Promise<void> {
  const current = target === undefined ? proxyOf(loaded) : loaded.project.proxy;
  await saveProxy(loaded, {
    ...current,
    target: target ?? proxyOf(loaded).target,
    ...(record && { record }),
  });
}

export async function removeProxy({
  folder,
  project,
}: LoadedProject): Promise<void> {
  const { proxy: _proxy, ...rest } = project;
  await saveProject(folder, rest);
}

function withoutHeader(
  { headers = {} }: Proxy,
  name: string,
): Record<string, string> {
  const same = (other: string) => other.toLowerCase() === name.toLowerCase();
  return Object.fromEntries(
    Object.entries(headers).filter(([other]) => !same(other)),
  );
}

export async function editProxyHeader(
  loaded: LoadedProject,
  name: string,
  value: string,
): Promise<void> {
  const proxy = proxyOf(loaded);
  const variable = variableFor(name);
  if (!(await saveVariable(loaded.folder, variable, value))) {
    throw new HostError(
      "refused",
      `เก็บค่าของ ${name} ในไฟล์ .env ไม่ได้ เพราะมีเครื่องหมายคำพูดครบทุกแบบ`,
    );
  }
  const headers = { ...withoutHeader(proxy, name), [name]: `\${${variable}}` };
  await saveProxy(loaded, { ...proxy, headers });
}

export async function removeProxyHeader(
  loaded: LoadedProject,
  name: string,
): Promise<void> {
  const proxy = proxyOf(loaded);
  await saveProxy(loaded, { ...proxy, headers: withoutHeader(proxy, name) });
}

export async function editPreset(
  { folder, project }: LoadedProject,
  {
    name,
    previousName,
    overrides,
  }: Pick<ParamsOf<"preset.save">, "name" | "previousName" | "overrides">,
): Promise<void> {
  const presets = project.presets ?? {};
  if (name !== previousName && Object.hasOwn(presets, name)) {
    throw new HostError("refused", `มี preset "${name}" แล้ว ใช้ชื่ออื่น`);
  }
  const next =
    previousName === null
      ? { ...presets, [name]: overrides }
      : Object.fromEntries(
          Object.entries(presets).map(([key, value]) =>
            key === previousName ? [name, overrides] : [key, value],
          ),
        );
  await saveProject(folder, withPresets(project, next));
}

export async function removePreset(
  { folder, project }: LoadedProject,
  name: string,
): Promise<void> {
  const { [name]: _removed, ...presets } = project.presets ?? {};
  await saveProject(folder, withPresets(project, presets));
}

export async function createStore(
  { folder, stores }: LoadedProject,
  name: string,
): Promise<void> {
  if (stores.some((store) => store.name === name)) {
    throw new HostError("refused", `มี store "${name}" แล้ว ใช้ชื่ออื่น`);
  }
  await saveSeed(folder, {
    name,
    key: defaultStateKey,
    limit: defaultStateLimit,
    seed: [],
  });
}

export async function editSeed(
  { folder, stores }: LoadedProject,
  name: string,
  seed: unknown,
): Promise<void> {
  const store = stores.find((other) => other.name === name);
  await saveSeed(folder, {
    key: defaultStateKey,
    limit: defaultStateLimit,
    ...store,
    name,
    seed: seed as StateItem[],
  });
}

export async function removeStore(
  { folder, project, mocks }: LoadedProject,
  name: string,
): Promise<void> {
  const users = mocks.filter(({ state }) => state === name).map(({ id }) => id);
  if (users.length > 0) {
    throw new HostError(
      "refused",
      `ลบ store "${name}" ไม่ได้ เพราะ mock เหล่านี้ใช้อยู่: ${users.join(", ")}`,
    );
  }
  if (project.state && Object.hasOwn(project.state, name)) {
    const { state, ...rest } = project;
    const { [name]: _removed, ...others } = state;
    const left = Object.keys(others).length > 0 ? { state: others } : {};
    await saveProject(folder, { ...rest, ...left });
  }
  await deleteSeed(folder, name);
}
