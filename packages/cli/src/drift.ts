import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  type Against,
  type Change,
  checkProject,
  type ResponseDrift,
} from "@mockvia/drift";
import { MockviaError } from "@mockvia/schema";
import { loadProject } from "@mockvia/schema/project-folder";
import { exitCodes, type Terminal } from "./run.js";

export const driftHelp = `ใช้งาน: mockvia drift [โฟลเดอร์ project] [ตัวเลือก]

ตรวจว่า mock ยังตรงกับ OpenAPI หรือ API จริงหรือไม่ ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน

ตัวเลือก:
  --openapi <ไฟล์หรือ URL>   ใช้ OpenAPI นี้แทนที่ตั้งไว้ใน mockvia.yaml
  --live                     ส่ง request ไป API จริงแล้วเทียบคำตอบ

ค่าที่คืน: 0 ตรงทั้งหมด, 1 มี mock ที่เก่าแล้ว, 2 ตรวจไม่สำเร็จ`;

const titles: Record<Against, string> = {
  openapi: "เทียบกับ OpenAPI",
  live: "เทียบกับ API จริง",
};

const marks = { same: "✓", changed: "✗", unchecked: "?" } as const;

const isUrl = (source: string) => /^https?:\/\//i.test(source);

function changeText({ kind, path, mock, real, isOptional }: Change): string {
  const field = path === "" ? "body ทั้งก้อน" : path;
  switch (kind) {
    case "added":
      return `mock ไม่มี ${field}${real ? ` (${real})` : ""}${isOptional ? " แต่ไม่บังคับ" : ""}`;
    case "removed":
      return `mock มี ${field} ที่ไม่มีแล้ว`;
    case "type":
      return `${field} เป็น ${mock} แต่ควรเป็น ${real}`;
  }
}

function linesOf({ mock, response, check }: ResponseDrift): string[] {
  const { result, reason, changes } = check;
  return [
    `  ${marks[result]} ${mock} > ${response}${reason ? `: ${reason}` : ""}`,
    ...changes.map((change) => `      ${changeText(change)}`),
  ];
}

function summary(drifts: readonly ResponseDrift[]): string {
  const count = (result: keyof typeof marks) =>
    drifts.filter(({ check }) => check.result === result).length;
  return `ตรง ${count("same")}, ไม่ตรง ${count("changed")}, ตรวจไม่ได้ ${count("unchecked")}`;
}

function readArgs(args: readonly string[]) {
  try {
    return parseArgs({
      args: [...args],
      allowPositionals: true,
      options: { openapi: { type: "string" }, live: { type: "boolean" } },
    });
  } catch {
    throw new MockviaError([
      { file: "", message: `ตัวเลือกไม่ถูกต้อง\n\n${driftHelp}` },
    ]);
  }
}

export async function drift(
  args: readonly string[],
  { folder, print }: Terminal,
): Promise<number> {
  const { positionals, values } = readArgs(args);
  const loaded = await loadProject(resolve(folder, positionals[0] ?? "."));
  const openapi =
    values.openapi === undefined || isUrl(values.openapi)
      ? values.openapi
      : resolve(folder, values.openapi);
  const wantsOpenApi =
    openapi !== undefined || loaded.project.openapi !== undefined;
  const sides: Against[] = [
    ...(wantsOpenApi || !values.live ? (["openapi"] as const) : []),
    ...(values.live ? (["live"] as const) : []),
  ];
  const all: ResponseDrift[] = [];
  for (const against of sides) {
    const drifts = await checkProject(loaded, { against, openapi });
    print(titles[against]);
    for (const line of drifts.flatMap(linesOf)) print(line);
    print(summary(drifts));
    all.push(...drifts);
  }
  if (all.some(({ check }) => check.result === "changed")) {
    return exitCodes.stale;
  }
  return all.some(({ check }) => check.result === "same")
    ? exitCodes.fine
    : exitCodes.failed;
}
