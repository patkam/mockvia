import { isDeepStrictEqual } from "node:util";
import { HostError, type ParamsOf, type SavedMock } from "@mockvia/protocol";
import {
  defaultStateKey,
  defaultStateLimit,
  didYouMean,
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

type Presets = NonNullable<ProjectFile["presets"]>;

function withPresets(project: ProjectFile, presets: Presets): ProjectFile {
  const { presets: _presets, ...rest } = project;
  return Object.keys(presets).length > 0 ? { ...rest, presets } : rest;
}

async function followMock(
  { folder, project }: LoadedProject,
  previousId: string,
  mock: MockFile | undefined,
): Promise<string[]> {
  const changed: string[] = [];
  const presets = Object.fromEntries(
    Object.entries(project.presets ?? {}).map(([name, overrides]) => {
      const response = overrides[previousId];
      if (response === undefined) return [name, overrides];
      const kept = mock && Object.hasOwn(mock.responses, response);
      if (!kept) changed.push(name);
      const next = Object.entries(overrides).flatMap(([id, target]) => {
        if (id !== previousId) return [[id, target]];
        return kept ? [[mock.id, target]] : [];
      });
      return [name, Object.fromEntries(next)];
    }),
  );
  await saveProject(folder, withPresets(project, presets));
  return changed;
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

export async function removeMock(
  loaded: LoadedProject,
  id: string,
): Promise<SavedMock> {
  await deleteMock(loaded.folder, id);
  return { changedPresets: await followMock(loaded, id, undefined) };
}

export async function editProject(
  { folder, project }: LoadedProject,
  changes: ParamsOf<"project.update">["changes"],
): Promise<void> {
  await saveProject(folder, { ...project, ...changes });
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
