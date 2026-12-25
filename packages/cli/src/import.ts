import { resolve } from "node:path";
import {
  type ImportPreview,
  locationOf,
  readImport,
  saveImported,
} from "@mockvia/importers";
import type { MockFile } from "@mockvia/schema";
import { loadProject } from "@mockvia/schema/project-folder";
import { type Command, exitCodes, readArgs } from "./command.js";

const help = `ใช้งาน: mockvia import <ไฟล์หรือ URL> [โฟลเดอร์ project] [ตัวเลือก]

สร้าง mock จาก OpenAPI 3, Swagger 2.0 หรือ Postman Collection v2.1 mock ที่มีอยู่แล้วจะถูกข้าม
ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน

ตัวเลือก:
  --dry-run       ดูว่าจะได้อะไรบ้าง โดยไม่บันทึก
  --overwrite     แทน mock ที่มีอยู่แล้วทั้งตัว
  --base-path     ใส่ path นำหน้าจากไฟล์ใน URL ของ mock เสมอ
  --no-base-path  ไม่ใส่ path นำหน้าจากไฟล์`;

const urlOf = ({ url }: MockFile) =>
  typeof url === "string" ? url : url.regex;

const countOf = (mocks: readonly MockFile[]) => {
  const total = (sizeOf: (mock: MockFile) => number) =>
    mocks.reduce((sum, mock) => sum + sizeOf(mock), 0);
  const responses = total((mock) => Object.keys(mock.responses).length);
  const matchers = total((mock) => mock.matchers?.length ?? 0);
  return `${mocks.length} mock, ${responses} response, ${matchers} matcher`;
};

function linesOf(
  { mocks, problems }: ImportPreview,
  overwrite: boolean | undefined,
): string[] {
  return [
    ...mocks.flatMap(({ mock, replaces, notes }) => {
      const mark = replaces === null ? "+" : overwrite ? "~" : "=";
      const skipped = mark === "=" ? " มีอยู่แล้ว จึงข้าม" : "";
      return [
        `  ${mark} ${mock.method} ${urlOf(mock)} (${mock.id})${skipped}`,
        ...(skipped === "" ? notes.map((note) => `      ${note}`) : []),
      ];
    }),
    ...problems.map(({ place, message }) => `  ✗ ${place}: ${message}`),
  ];
}

export const importMocks: Command = {
  summary: "สร้าง mock จาก OpenAPI, Swagger หรือ Postman",
  help,
  async run(args, { folder, print }) {
    const { positionals, values } = readArgs(args, help, {
      least: 1,
      most: 2,
      options: {
        "dry-run": { type: "boolean" },
        overwrite: { type: "boolean" },
        "base-path": { type: "boolean" },
        "no-base-path": { type: "boolean" },
      },
    });
    const [source = "", place = "."] = positionals;
    const loaded = await loadProject(resolve(folder, place));
    const { proxy } = loaded.project;
    const targetPath = proxy ? new URL(proxy.target).pathname : "";
    const preview = await readImport(locationOf(folder, source), {
      mocks: loaded.mocks,
      usesBasePath: values["no-base-path"] ? false : values["base-path"],
      targetPath: targetPath.replace(/\/+$/, ""),
    });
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
      if (changedPresets.length > 0) {
        print(`เอา response ที่ไม่มีแล้วออกจาก preset ${changedPresets.join(", ")}`);
      }
    }
    return preview.mocks.length === 0 ? exitCodes.failed : exitCodes.fine;
  },
};
