import { isAbsolute, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { nameOfSource, readText } from "@mockvia/importers";
import { HostError, type ParamsOf, type SavedMock } from "@mockvia/protocol";
import { saveVariable, variableFor } from "@mockvia/proxy";
import {
  defaultStateKey,
  defaultStateLimit,
  didYouMean,
  type MockFile,
  MockviaError,
  type ProjectFile,
  presetsAfter,
  presetsFor,
  type ResourceData,
  type StateItem,
  sampleResourceData,
  withPresets,
  withRoutes,
  writtenMocks,
} from "@mockvia/schema";
import {
  deleteMock,
  deleteResource,
  deleteSeed,
  type LoadedProject,
  projectFileName,
  putResource,
  readResourceText,
  resourcesFolderName,
  saveMock,
  saveProject,
  saveSeed,
  stateFolderName,
} from "@mockvia/schema/project-folder";

type Proxy = NonNullable<ProjectFile["proxy"]>;

export function mocksWith(
  loaded: LoadedProject,
  previousId: string | undefined,
  mock?: MockFile,
): MockFile[] {
  const position = ({ order = 0 }: MockFile) => order;
  const others = writtenMocks(loaded).filter(({ id }) => id !== previousId);
  const written = [...others, ...(mock ? [mock] : [])].sort(
    (left, right) =>
      position(left) - position(right) || (left.id < right.id ? -1 : 1),
  );
  return withRoutes(loaded.resources, written).mocks;
}

async function followMock(
  loaded: LoadedProject,
  previousId: string | undefined,
  mock: MockFile | undefined,
): Promise<string[]> {
  const { folder, project } = loaded;
  const { presets = {} } = project;
  const moved =
    previousId === undefined || mock === undefined
      ? { presets, changed: [] }
      : presetsAfter(presets, previousId, mock);
  const after = presetsFor(moved.presets, mocksWith(loaded, previousId, mock));
  const changed = [...new Set([...moved.changed, ...after.changed])];
  if (previousId !== undefined || changed.length > 0) {
    await saveProject(folder, withPresets(project, after.presets));
  }
  return changed;
}

export function checkNames(
  { stores, resources }: LoadedProject,
  { id, state, responses }: MockFile,
): void {
  const known = resources.map(({ name }) => name);
  for (const { resource } of Object.values(responses)) {
    if (resource === undefined || known.includes(resource)) continue;
    throw new MockviaError([
      {
        file: `${id}.yaml`,
        message: `ไม่มี resource "${resource}"${didYouMean(resource, known)} ให้สร้างไฟล์ ${resourcesFolderName}/${resource}.json หรือแก้ชื่อ`,
      },
    ]);
  }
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
  checkNames(loaded, mock);
  await saveMock(folder, mock, base?.id);
  return { changedPresets: await followMock(loaded, base?.id, mock) };
}

export async function removeMock(
  loaded: LoadedProject,
  id: string,
): Promise<SavedMock> {
  const owner = loaded.generated.find(({ mock }) => mock.id === id)?.resource;
  if (owner !== undefined) {
    throw new HostError(
      "refused",
      `ลบ mock นี้ไม่ได้ เพราะสร้างจาก resource "${owner}" ให้ลบ resource แทน`,
    );
  }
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
  const { openapi, fake, ...others } = changes;
  const {
    openapi: current,
    fake: fakeNow,
    ...rest
  } = { ...project, ...others };
  const fakeSettings = fake === undefined ? fakeNow : fake;
  const source = openapi === undefined ? current : openapi;
  await saveProject(folder, {
    ...rest,
    ...(fakeSettings && { fake: fakeSettings }),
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

export async function createResource(
  loaded: LoadedProject,
  { name, prefix, from }: Omit<ParamsOf<"resource.create">, "path">,
): Promise<void> {
  if (loaded.resources.some((resource) => resource.name === name)) {
    throw new HostError("refused", `มี resource "${name}" แล้ว ใช้ชื่ออื่น`);
  }
  const seed: ResourceData =
    from === null
      ? sampleResourceData
      : readResourceText(nameOfSource(from), await readText(from));
  await putResource(loaded, { name, seed, ...(prefix && { prefix }) });
}

function resourceOf({ resources }: LoadedProject, name: string) {
  const resource = resources.find((other) => other.name === name);
  if (!resource) throw new HostError("refused", `ไม่มี resource "${name}"`);
  return resource;
}

export async function editResource(
  loaded: LoadedProject,
  { name, changes }: Omit<ParamsOf<"resource.update">, "path">,
): Promise<SavedMock> {
  const { prefix, ...others } = changes;
  const { prefix: current, ...resource } = resourceOf(loaded, name);
  const wanted = prefix === undefined ? current : prefix;
  const next = { ...resource, ...others, ...(wanted && { prefix: wanted }) };
  return { changedPresets: await putResource(loaded, next) };
}

export async function saveResourceSeed(
  loaded: LoadedProject,
  name: string,
  seed: ResourceData,
): Promise<void> {
  await putResource(loaded, { ...resourceOf(loaded, name), seed });
}

export async function removeResource(
  loaded: LoadedProject,
  name: string,
): Promise<SavedMock> {
  const users = writtenMocks(loaded)
    .filter(({ responses }) =>
      Object.values(responses).some(({ resource }) => resource === name),
    )
    .map(({ id }) => id);
  if (users.length > 0) {
    throw new HostError(
      "refused",
      `ลบ resource "${name}" ไม่ได้ เพราะ mock เหล่านี้ใช้อยู่: ${users.join(", ")}`,
    );
  }
  return { changedPresets: await deleteResource(loaded, name) };
}
