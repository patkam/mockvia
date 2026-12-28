import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { MatchAnswer } from "@mockvia/control-client";
import { type Command, exitCodes, readArgs, refuse } from "./command.js";
import { clientOf, controlHelp, controlOptions } from "./control.js";

const help = `ใช้งาน: mockvia match <method> <url> [ตัวเลือก]

บอกว่า request นี้จะได้ response ไหน และ matcher ที่ไม่ตรงเป็นเพราะอะไร โดยไม่ส่ง request จริง

ตัวเลือก:
  --body <ไฟล์>              body ของ request
  --header <"ชื่อ: ค่า">       header ของ request ใส่ได้หลายครั้ง
${controlHelp}

ค่าที่คืน: 0 มี response ที่ตรง, 1 ไม่มี response ที่ตรง, 2 ทำไม่สำเร็จ`;

function headersOf(
  lines: readonly string[],
  body: string | undefined,
): Record<string, string> {
  const given = lines.map((line): [string, string] => {
    const [, name, value] = /^([^:\s]+):\s*(.*)$/s.exec(line) ?? [];
    if (name === undefined || value === undefined) {
      throw refuse(`--header "${line}" ไม่ถูกต้อง ให้เขียนแบบ "ชื่อ: ค่า"`);
    }
    return [name, value];
  });
  const hasType = given.some(([name]) => /^content-type$/i.test(name));
  return Object.fromEntries([
    ...(body !== undefined && !hasType && isJson(body)
      ? [["Content-Type", "application/json"]]
      : []),
    ...given,
  ]);
}

function wantedText(is: unknown): string {
  return is === undefined ? "" : JSON.stringify(is);
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

async function readBody(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    throw refuse(`เปิดไฟล์ ${file} ไม่ได้ (${(error as Error).message})`);
  }
}

function conditionLines(
  node: MatchAnswer["tried"][number]["conditions"][number],
  indent: string,
  inGroup = false,
): string[] {
  const mark = inGroup ? (node.matched ? "✓ " : "✗ ") : "";
  if ("conditions" in node) {
    return [
      `${indent}${mark || "✗ "}${node.match === "any" ? "ตรงข้อใดข้อหนึ่ง" : "ตรงทุกข้อ"}`,
      ...node.conditions.flatMap((inner) =>
        conditionLines(inner, `${indent}  `, true),
      ),
    ];
  }
  const { part, name, message = wantedText(node.is) } = node;
  return [`${indent}${mark}${[part, name, message].filter(Boolean).join(" ")}`];
}

function linesOf(answer: MatchAnswer): string[] {
  const { mock, response, outcome, tried, forwarded } = answer;
  const missed = tried.flatMap(({ id, matched, conditions }) =>
    matched
      ? [`  ✓ ${id}`]
      : [
          `  ✗ ${id}`,
          ...conditions
            .filter((node) => !node.matched)
            .flatMap((node) => conditionLines(node, "      ")),
        ],
  );
  const by = { override: " (override)", default: " (default)" } as const;
  const way =
    outcome === "override" || outcome === "default" ? by[outcome] : "";
  const result =
    response !== undefined
      ? `response: ${response}${way}`
      : forwarded
        ? "ไม่มี response ที่ตรง จะส่งต่อไป API จริง"
        : "ไม่มี response ที่ตรง";
  return [
    mock === undefined ? "ไม่มี mock ที่ตรง" : `mock: ${mock}`,
    ...missed,
    result,
  ];
}

export const match: Command = {
  summary: "บอกว่า request จะได้ response ไหน โดยไม่ส่งจริง",
  help,
  async run(args, terminal) {
    const { positionals, values } = readArgs(args, help, {
      least: 2,
      most: 2,
      options: {
        ...controlOptions,
        body: { type: "string" },
        header: { type: "string", multiple: true },
      },
    });
    const [method = "", url = ""] = positionals;
    const body =
      values.body === undefined
        ? undefined
        : await readBody(resolve(terminal.folder, values.body));
    const headers = headersOf(values.header ?? [], body);
    const client = await clientOf(terminal, values);
    const answer = await client.match({
      method,
      url,
      headers,
      ...(body !== undefined && { body }),
    });
    for (const line of linesOf(answer)) terminal.print(line);
    return answer.response === undefined ? exitCodes.negative : exitCodes.fine;
  },
};
