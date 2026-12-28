import { isAbsolute, relative } from "node:path";
import { nameOfSource, readText } from "@mockvia/importers";
import { HostError, type ParamsOf, type SavedMock } from "@mockvia/protocol";
import { saveVariable, variableFor } from "@mockvia/proxy";
import {
  defaultStateKey,
  defaultStateLimit,
  type ProjectFile,
  type ResourceData,
  type StateItem,
  sampleResourceData,
  writtenMocks,
} from "@mockvia/schema";
import {
  deleteResource,
  deleteSeed,
  type LoadedProject,
  putResource,
  readResourceText,
  saveProject,
  saveSeed,
} from "@mockvia/schema/project-folder";

type Proxy = NonNullable<ProjectFile["proxy"]>;

function sourceInProject(folder: string, source: string): string {
  if (!isAbsolute(source)) return source;
  return relative(folder, source).replaceAll("\\", "/");
}

export async function editProject(
  { folder, project }: LoadedProject,
  changes: ParamsOf<"project.update">["changes"],
): Promise<void> {
  const { openapi, graphql, fake, ...others } = changes;
  const {
    openapi: openapiNow,
    graphql: graphqlNow,
    fake: fakeNow,
    ...rest
  } = { ...project, ...others };
  const fakeSettings = fake === undefined ? fakeNow : fake;
  const sources = {
    openapi: openapi === undefined ? openapiNow : openapi,
    graphql: graphql === undefined ? graphqlNow : graphql,
  };
  await saveProject(folder, {
    ...rest,
    ...(fakeSettings && { fake: fakeSettings }),
    ...Object.fromEntries(
      Object.entries(sources).flatMap(([name, source]) =>
        source ? [[name, sourceInProject(folder, source)]] : [],
      ),
    ),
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
