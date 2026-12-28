import { isDeepStrictEqual } from "node:util";
import { HostError, type SavedMock } from "@mockvia/protocol";
import {
  didYouMean,
  type MockFile,
  MockviaError,
  presetsAfter,
  presetsFor,
  withPresets,
  withRoutes,
  writtenMocks,
} from "@mockvia/schema";
import {
  deleteMock,
  type LoadedProject,
  projectFileName,
  resourcesFolderName,
  saveMock,
  saveProject,
  stateFolderName,
} from "@mockvia/schema/project-folder";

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

export interface MockEdit {
  mock: MockFile;
  base: MockFile | null;
}

export async function editMock(
  loaded: LoadedProject,
  { mock, base }: MockEdit,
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
