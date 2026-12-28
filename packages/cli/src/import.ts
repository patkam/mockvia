import { stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  type HarSummary,
  type ImportPreview,
  locationOf,
  readDbText,
  readImport,
  saveImported,
} from "@mockvia/importers";
import {
  endpointText,
  type MockFile,
  projectFileSchema,
  type ResourceData,
  slug,
} from "@mockvia/schema";
import {
  loadProject,
  projectFileName,
  putResource,
  readResourceText,
  saveProject,
} from "@mockvia/schema/project-folder";
import {
  type Command,
  exitCodes,
  readArgs,
  refuse,
  type Terminal,
} from "./command.js";

const help = `ใช้งาน: mockvia import <ไฟล์หรือ URL> [โฟลเดอร์ project] [ตัวเลือก]

สร้าง mock จาก OpenAPI 3, Swagger 2.0, GraphQL schema, Postman Collection v2.1 หรือ HAR
mock ที่มีอยู่แล้วจะถูกข้าม
ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน

ถ้าเป็นไฟล์ db.json แบบ json-server จะเก็บไฟล์ไว้ใน resources/ และสร้าง API ที่เพิ่ม แก้ ลบ ค้นหาได้ให้
ถ้าโฟลเดอร์นั้นยังไม่มี project จะสร้างให้ด้วย

ตัวเลือก:
  --dry-run       ดูว่าจะได้อะไรบ้าง โดยไม่บันทึก
  --overwrite     แทน mock ที่มีอยู่แล้วทั้งตัว หรือแทนข้อมูลของ resource ชื่อเดียวกัน
  --prefix <path> ใส่หน้า URL ของ API ที่สร้างจาก db.json เช่น /api
  --base-path     ใส่ path นำหน้าจากไฟล์ใน URL ของ mock เสมอ
  --no-base-path  ไม่ใส่ path นำหน้าจากไฟล์

ตัวเลือกสำหรับ GraphQL schema (ไฟล์ SDL หรือผล introspection):
  --graphql-url <path>  URL ที่รับ GraphQL ไม่ใส่คือ /graphql

ตัวเลือกสำหรับ HAR:
  --host <host>   เอาเฉพาะ host นี้ ใส่ซ้ำได้
  --path <path>   เอาเฉพาะ path นี้และที่อยู่ข้างใต้ เช่น /api ใส่ซ้ำได้
  --merge-ids     รวม path ที่ต่างกันแค่ id เช่น /orders/101 กับ /orders/102`;

const countOf = (mocks: readonly MockFile[]) => {
  const total = (sizeOf: (mock: MockFile) => number) =>
    mocks.reduce((sum, mock) => sum + sizeOf(mock), 0);
  const responses = total((mock) => Object.keys(mock.responses).length);
  const matchers = total((mock) => mock.matchers?.length ?? 0);
  return `${mocks.length} mock, ${responses} response, ${matchers} matcher`;
};

function harLines({ hosts, pageFiles, mergeable, mergesIds }: HarSummary) {
  const names = hosts.map(({ name, count }) => `${name} (${count})`);
  return [
    ...(names.length > 1 ? [`host ในไฟล์: ${names.join(", ")}`] : []),
    ...(pageFiles > 0
      ? [`ข้าม ${pageFiles} request ที่เป็นไฟล์ของหน้าเว็บ เช่น HTML, CSS และรูป`]
      : []),
    ...(mergeable.length > 0 && !mergesIds
      ? [`รวมด้วย --merge-ids ได้: ${mergeable.join(", ")}`]
      : []),
  ];
}

function linesOf(
  { mocks, problems, har }: ImportPreview,
  overwrite: boolean | undefined,
): string[] {
  return [
    ...mocks.flatMap(({ mock, replaces, notes }) => {
      const mark = replaces === null ? "+" : overwrite ? "~" : "=";
      const skipped = mark === "=" ? " มีอยู่แล้ว จึงข้าม" : "";
      return [
        `  ${mark} ${endpointText(mock)} (${mock.id})${skipped}`,
        ...(skipped === "" ? notes.map((note) => `      ${note}`) : []),
      ];
    }),
    ...problems.map(({ place, message }) => `  ✗ ${place}: ${message}`),
    ...(har ? harLines(har) : []),
  ];
}

const isMissing = (path: string) =>
  stat(path).then(
    () => false,
    () => true,
  );

interface DbImport {
  source: string;
  seed: ResourceData;
  project: string;
  prefix: string | undefined;
  overwrite: boolean | undefined;
  isDryRun: boolean | undefined;
}

function checkPrefix(prefix: string | undefined): void {
  const { error } = projectFileSchema.shape.resources.safeParse({
    db: { ...(prefix !== undefined && { prefix }) },
  });
  if (error) throw refuse(`--prefix ${error.issues[0]?.message}`);
}

async function importDb(
  { source, seed, project, prefix, overwrite, isDryRun }: DbImport,
  { print }: Terminal,
): Promise<void> {
  checkPrefix(prefix);
  const file = join(project, projectFileName);
  const name = slug(basename(source).replace(/\.[^.]*$/, "")) || "db";
  const isNew = await isMissing(file);
  const loaded = isNew ? undefined : await loadProject(project);
  const current = loaded?.resources.find((one) => one.name === name);
  if (current && !overwrite) {
    throw refuse(
      `มี resource "${name}" แล้ว ใส่ --overwrite เพื่อแทนข้อมูลเดิม หรือเปลี่ยนชื่อไฟล์`,
    );
  }
  const next = {
    ...current,
    name,
    seed,
    ...(prefix !== undefined && { prefix }),
  };
  print(basename(source));
  for (const [collection, content] of Object.entries(seed)) {
    const size = Array.isArray(content) ? `${content.length} รายการ` : "object";
    print(`  + ${next.prefix ?? ""}/${collection} (${size})`);
  }
  if (isDryRun) {
    print(`จะสร้าง resource "${name}" ยังไม่ได้บันทึก`);
    return;
  }
  if (isNew) {
    await saveProject(project, { name: basename(project) });
    print(`สร้าง project ใหม่ที่ ${project}`);
  }
  const changedPresets = await putResource(await loadProject(project), next);
  print(`สร้าง resource "${name}" ใน resources/${name}.json`);
  tellPresets(changedPresets, print);
}

function tellPresets(names: readonly string[], print: Terminal["print"]): void {
  if (names.length === 0) return;
  print(`เอา response ที่ไม่มีแล้วออกจาก preset ${names.join(", ")}`);
}

export const importMocks: Command = {
  summary: "สร้าง mock จาก OpenAPI, GraphQL, Postman, HAR หรือ db.json",
  help,
  async run(args, terminal) {
    const { folder, print } = terminal;
    const { positionals, values } = readArgs(args, help, {
      least: 1,
      most: 2,
      options: {
        "dry-run": { type: "boolean" },
        overwrite: { type: "boolean" },
        "base-path": { type: "boolean" },
        "no-base-path": { type: "boolean" },
        prefix: { type: "string" },
        host: { type: "string", multiple: true },
        path: { type: "string", multiple: true },
        "merge-ids": { type: "boolean" },
        "graphql-url": { type: "string" },
      },
    });
    const [source = "", place = "."] = positionals;
    const {
      host,
      path: paths,
      "merge-ids": mergesIds,
      "graphql-url": url,
    } = values;
    const location = locationOf(folder, source);
    const db = await readDbText(location);
    if (db !== undefined) {
      const wanted = {
        source: location,
        seed: readResourceText(location, db),
        project: resolve(folder, place),
        prefix: values.prefix,
        overwrite: values.overwrite,
        isDryRun: values["dry-run"],
      };
      await importDb(wanted, terminal);
      return exitCodes.fine;
    }
    if (values.prefix !== undefined) {
      throw refuse("--prefix ใช้ได้เฉพาะกับไฟล์ db.json");
    }
    const loaded = await loadProject(resolve(folder, place));
    const { proxy } = loaded.project;
    const targetPath = proxy ? new URL(proxy.target).pathname : "";
    const preview = await readImport(location, {
      mocks: loaded.mocks,
      usesBasePath: values["no-base-path"] ? false : values["base-path"],
      targetPath: targetPath.replace(/\/+$/, ""),
      har: { hosts: host, paths, mergesIds },
      graphql: { url },
    });
    if (preview.har === null && (host || paths || mergesIds)) {
      throw refuse("--host, --path และ --merge-ids ใช้ได้เฉพาะกับไฟล์ HAR");
    }
    if (preview.graphql === null && url !== undefined) {
      throw refuse("--graphql-url ใช้ได้เฉพาะกับ GraphQL schema");
    }
    print(preview.title);
    for (const line of linesOf(preview, values.overwrite)) print(line);
    const wanted = preview.mocks
      .filter(({ replaces }) => replaces === null || values.overwrite)
      .map(({ mock }) => mock);
    if (values["dry-run"]) {
      print(`จะสร้าง ${countOf(wanted)} ยังไม่ได้บันทึก`);
    } else {
      const { replaced, changedPresets } = await saveImported(loaded, wanted);
      print(`สร้าง ${countOf(wanted)} (เขียนทับ ${replaced.length} mock)`);
      tellPresets(changedPresets, print);
    }
    return preview.mocks.length === 0 ? exitCodes.failed : exitCodes.fine;
  },
};
