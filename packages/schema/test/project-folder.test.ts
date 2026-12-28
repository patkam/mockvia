import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type MockFile, MockviaError } from "../src/index.js";
import {
  deleteMock,
  deleteSeed,
  loadProject,
  saveMock,
  saveProject,
  saveSeed,
} from "../src/project-folder.js";

const example = fileURLToPath(
  new URL("../../../examples/shop-demo", import.meta.url),
);
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-"));
});

afterEach(() => rm(folder, { recursive: true, force: true }));

const route = (name: string) => join(folder, "routes", name);
const read = (file: string) => readFile(file, "utf8");
const useExample = () => cp(example, folder, { recursive: true });

async function usersSearch() {
  const { mocks } = await loadProject(folder);
  return mocks.find(({ id }) => id === "users-search") as MockFile;
}

async function write(files: Record<string, string>) {
  await mkdir(join(folder, "routes"), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(folder, name), text);
  }
}

async function errorsOf(action: Promise<unknown>) {
  const error = await action.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof MockviaError)) throw error ?? new Error("no error");
  return error.diagnostics.map(({ file, line, message }) => ({
    file: file.slice(folder.length + 1).replaceAll("\\", "/"),
    line,
    message,
  }));
}

function mockOf(id: string): MockFile {
  return { id, method: "GET", url: `/${id}`, responses: { ok: { body: id } } };
}

test("loading and saving the example leaves every byte as it was", async () => {
  await useExample();
  const { project, mocks, warnings } = await loadProject(folder);
  await saveProject(folder, project);
  await Promise.all(mocks.map((mock) => saveMock(folder, mock)));
  expect(warnings).toEqual([]);
  for (const file of ["mockvia.yaml", "routes/users-search.yaml"]) {
    expect(await read(join(folder, file))).toBe(
      await read(join(example, file)),
    );
  }
});

test("changing one value changes only that value", async () => {
  await useExample();
  const file = route("users-search.yaml");
  const before = await read(file);
  const mock = await usersSearch();
  (mock.responses.b as { status: number }).status = 503;
  mock.default = "a";
  await saveMock(folder, mock);
  expect(await read(file)).toBe(
    before
      .replace("Body xxx }, status: 200", "Body xxx }, status: 503")
      .replace("default: not-found", "default: a"),
  );
});

test("a mock that starts using groups is saved as version 2", async () => {
  const file = route("users-search.yaml");
  await write({
    "mockvia.yaml": "name: x\n",
    "routes/users-search.yaml":
      "id: users-search\nmethod: GET\nurl: /m\nresponses: { a: {} }\nmatchers: []\n",
  });
  const mock = await usersSearch();
  await saveMock(folder, mock);
  expect(await read(file)).not.toContain("schemaVersion: 2");
  mock.matchers?.push({
    id: "either",
    groups: [
      {
        any: [
          { body: "type", is: "vip" },
          { body: "type", is: "gold" },
        ],
      },
    ],
    response: "a",
  });
  await saveMock(folder, mock);
  expect(await read(file)).toContain("schemaVersion: 2");
  expect((await usersSearch()).matchers?.at(-1)?.groups).toHaveLength(1);
});

test("adding, removing and reordering keeps comments and the order of keys", async () => {
  await write({
    "mockvia.yaml": "name: x\n",
    "routes/m.yaml": `# หัวไฟล์
url: /m
id: m # ชื่อ
method: GET
responses:
  # ตอบปกติ
  ok: { status: 200 }
  old: { status: 410 }
matchers:
  - id: one # ตัวแรก
    query: { a: "1" }
    response: ok
  - id: two # ตัวที่สอง
    query: { a: "2" }
    response: ok
`,
  });
  const [mock] = (await loadProject(folder)).mocks as [MockFile];
  const { old: _old, ...responses } = mock.responses;
  await saveMock(folder, {
    ...mock,
    responses: { ...responses, error: { status: 500 } },
    matchers: [
      ...(mock.matchers ?? []).toReversed(),
      { id: "three", query: { a: "3" }, response: "error" },
    ],
  });
  expect(await read(route("m.yaml"))).toBe(`# หัวไฟล์
url: /m
id: m # ชื่อ
method: GET
responses:
  # ตอบปกติ
  ok: { status: 200 }
  error:
    status: 500
matchers:
  - id: two # ตัวที่สอง
    query: { a: "2" }
    response: ok
  - id: one # ตัวแรก
    query: { a: "1" }
    response: ok
  - id: three
    query:
      a: "3"
    response: error
`);
});

test("values that need quotes, blocks and blanks are written so they read back", async () => {
  await write({
    "mockvia.yaml": "name: x\n",
    "routes/m.yaml":
      "id: m\nmethod: GET\nurl: /m\nresponses:\n  ok: { body: hi }\n  block:\n    body: |\n      one\n      two\n  blank:\n    body:\n  list:\n    body: [1, 2, 3]\n",
  });
  const [mock] = (await loadProject(folder)).mocks as [MockFile];
  const responses = {
    ok: { body: "a, b: {c} # d\nnext" },
    block: { body: "one\nthree\n" },
    blank: { body: "x" },
    list: { body: [1, { id: 2 }] },
  };
  await saveMock(folder, { ...mock, responses });
  expect((await loadProject(folder)).mocks[0]?.responses).toEqual(responses);
});

test("a file that uses anchors is still saved with the right values", async () => {
  await write({
    "mockvia.yaml": "name: x\n",
    "routes/m.yaml":
      "id: m\nmethod: GET\nurl: /m\nresponses:\n  a: &same { status: 200 }\n  b: *same\n",
  });
  const [mock] = (await loadProject(folder)).mocks as [MockFile];
  const responses = { a: { status: 201 }, b: { status: 200 } };
  await saveMock(folder, { ...mock, responses });
  expect((await loadProject(folder)).mocks[0]?.responses).toEqual(responses);
});

test("Windows line endings stay", async () => {
  await write({
    "mockvia.yaml": "name: x # ชื่อ\r\nport: 4001\r\n",
  });
  await saveProject(folder, { name: "x", port: 4001, controlPort: 4002 });
  expect(await read(join(folder, "mockvia.yaml"))).toBe(
    "name: x # ชื่อ\r\nport: 4001\r\ncontrolPort: 4002\r\n",
  );
});

test("new files start with the schema version and leave nothing else behind", async () => {
  await saveProject(folder, { name: "new" });
  await saveMock(folder, mockOf("b"));
  await saveMock(folder, mockOf("a"));
  expect(await read(join(folder, "mockvia.yaml"))).toBe(
    "schemaVersion: 1\nname: new\n",
  );
  expect(await readdir(join(folder, "routes"))).toEqual(["a.yaml", "b.yaml"]);
  const { mocks } = await loadProject(folder);
  expect(mocks.map(({ id }) => id)).toEqual(["a", "b"]);
});

test("a project needs no routes yet", async () => {
  await saveProject(folder, { name: "empty" });
  expect((await loadProject(folder)).mocks).toEqual([]);
});

test("two mocks can use the same response and matcher ids", async () => {
  const matchers = [{ id: "same", query: { a: 1 }, response: "ok" }];
  await saveProject(folder, { name: "x" });
  await saveMock(folder, { ...mockOf("a"), matchers });
  await saveMock(folder, { ...mockOf("b"), matchers });
  expect((await loadProject(folder)).mocks).toHaveLength(2);
});

test("a mock that is wrong is not saved", async () => {
  await saveProject(folder, { name: "x" });
  await saveMock(folder, mockOf("a"));
  const before = await read(route("a.yaml"));
  const errors = await errorsOf(
    saveMock(folder, { ...mockOf("a"), default: "gone" }),
  );
  expect(errors[0]?.message).toContain('ไม่มี response "gone"');
  expect(await read(route("a.yaml"))).toBe(before);
});

test("an id cannot put a file outside routes", async () => {
  await expect(saveMock(folder, mockOf("../../x"))).rejects.toThrow(
    MockviaError,
  );
  expect(await readdir(folder)).toEqual([]);
});

test("a file with broken YAML is not overwritten", async () => {
  await write({ "mockvia.yaml": "name: [\n" });
  await expect(saveProject(folder, { name: "x" })).rejects.toThrow(
    MockviaError,
  );
  expect(await read(join(folder, "mockvia.yaml"))).toBe("name: [\n");
});

test("a folder without mockvia.yaml says what to choose", async () => {
  expect(await errorsOf(loadProject(folder))).toEqual([
    {
      file: "mockvia.yaml",
      line: undefined,
      message: "ไม่พบไฟล์นี้ ให้เลือกโฟลเดอร์ที่มี mockvia.yaml หรือสร้าง project ใหม่",
    },
  ]);
});

test("the errors of every file come together", async () => {
  await write({
    "mockvia.yaml": "name: x\nport: no\n",
    "routes/a.yaml": "id: b\nmethod: GET\nurl: /a\nresponses: {}\n",
    "routes/c.yml": "id: c\nmethod: GET\nurl: /c\nresponses: {}\n",
    "routes/notes.txt": "ignored",
  });
  expect(await errorsOf(loadProject(folder))).toEqual([
    { file: "mockvia.yaml", line: 2, message: '"port" ต้องเป็นตัวเลข' },
    {
      file: "routes/a.yaml",
      line: 1,
      message: 'id "b" ไม่ตรงกับชื่อไฟล์ a.yaml ให้เปลี่ยนชื่อไฟล์เป็น b.yaml หรือแก้ id',
    },
    {
      file: "routes/c.yml",
      line: 1,
      message: 'id "c" ไม่ตรงกับชื่อไฟล์ c.yml ให้เปลี่ยนชื่อไฟล์เป็น c.yaml หรือแก้ id',
    },
  ]);
});

test("presets point at mocks and responses that exist", async () => {
  await write({
    "mockvia.yaml":
      "name: x\npresets:\n  ระบบล่ม:\n    get-cat: ok\n    get-cart: down\n",
    "routes/get-cart.yaml":
      "id: get-cart\nmethod: GET\nurl: /cart\nresponses: { ok: {} }\n",
  });
  expect(await errorsOf(loadProject(folder))).toEqual([
    {
      file: "mockvia.yaml",
      line: 4,
      message:
        'preset "ระบบล่ม" ชี้ mock "get-cat" ที่ไม่มีใน routes/ หมายถึง "get-cart" ใช่ไหม ให้แก้ชื่อหรือลบบรรทัดนี้',
    },
    {
      file: "mockvia.yaml",
      line: 5,
      message:
        'preset "ระบบล่ม": ไม่มี response "down" ใน mock "get-cart" ที่มีคือ ok ให้เพิ่ม response นี้หรือแก้ชื่อให้ตรง',
    },
  ]);
});

test("a mock saved under a new id moves its file and keeps the comments", async () => {
  await useExample();
  const others = (await readdir(join(folder, "routes"))).filter(
    (file) => file !== "users-search.yaml",
  );
  const mock = await usersSearch();
  await saveMock(folder, { ...mock, id: "find-users" }, mock.id);
  expect((await readdir(join(folder, "routes"))).sort()).toEqual(
    ["find-users.yaml", ...others].sort(),
  );
  expect(await read(route("find-users.yaml"))).toContain(
    "# ตรวจจากบนลงล่าง ตัวแรกที่ตรงชนะ",
  );
  await deleteMock(folder, "find-users");
  expect(await readdir(join(folder, "routes"))).toEqual(others);
});

test("saves the seed of a store only when it can be loaded again", async () => {
  await write({ "mockvia.yaml": "name: a" });
  const store = { name: "cart", key: "id", limit: 1 };
  await saveSeed(folder, { ...store, seed: [{ id: 1 }] });
  expect((await loadProject(folder)).stores).toEqual([
    { ...store, limit: 1000, seed: [{ id: 1 }] },
  ]);
  const seed = [{ id: 1 }, { id: 2 }];
  expect(await errorsOf(saveSeed(folder, { ...store, seed }))).toHaveLength(1);
  await deleteSeed(folder, "cart");
  await deleteSeed(folder, "cart");
  expect((await loadProject(folder)).stores).toEqual([]);
});

test("keeps conditions that are switched off, and notes", async () => {
  await write({ "mockvia.yaml": "name: a" });
  const mock: MockFile = {
    ...mockOf("a"),
    responses: {
      ok: { off: { headers: { "X-A": "1" } }, notes: { headers: { b: "n" } } },
    },
    matchers: [
      {
        id: "m",
        query: { a: "1" },
        off: { query: { b: "2" }, fields: { "c.d": { exists: true } } },
        notes: { query: { a: "ชื่อ" } },
        response: "ok",
      },
    ],
  };
  await saveMock(folder, mock);
  const loaded = await loadProject(folder);
  expect(loaded.mocks[0]).toMatchObject(mock);
  expect(loaded.warnings).toEqual([]);
});
