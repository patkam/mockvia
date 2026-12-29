import { resolve } from "node:path";
import { isLoopback } from "@mockvia/engine";
import { serveMcp } from "@mockvia/mcp";
import manifest from "../package.json" with { type: "json" };
import { type Command, exitCodes, readArgs, refuse } from "./command.js";
import { clientOf } from "./control.js";
import { Settings } from "./settings.js";

const help = `ใช้งาน: mockvia mcp [โฟลเดอร์ project] [ตัวเลือก]

ให้ Claude ดูและแก้ mock ของ project ผ่าน MCP (stdio) โปรแกรมของ Claude เป็นตัวเปิดคำสั่งนี้เอง
ทุกคำสั่งของ Claude ถูกบันทึกใน .mockvia/mcp-log ของ project

ตัวเลือก:
  --read-only        ให้ดูได้อย่างเดียว ไม่มี tool ที่แก้ไฟล์หรือสั่ง mock server
  --url <URL>        control API บนเครื่องนี้ ไม่ใส่คือ controlPort ใน mockvia.yaml ของ project
  --token <ข้อความ>    token ของ control API ไม่ใส่คือ MOCKVIA_TOKEN`;

const options = {
  "read-only": { type: "boolean" },
  url: { type: "string" },
  token: { type: "string" },
} as const;

export const mcp: Command = {
  summary: "ให้ Claude ดูและแก้ mock ผ่าน MCP",
  help,
  async run(args, terminal) {
    const { positionals, values } = readArgs(args, help, { most: 1, options });
    const settings = new Settings(values, terminal.env);
    const url = settings.url("url");
    if (url !== undefined && !isLoopback(hostOf(url))) {
      throw refuse(
        "mockvia mcp ใช้กับ control API บนเครื่องนี้เท่านั้น เช่น http://127.0.0.1:4100",
      );
    }
    const folder = resolve(terminal.folder, positionals[0] ?? ".");
    await serveMcp(
      {
        folder,
        version: manifest.version,
        isReadOnly: settings.isOn("read-only"),
        isChosen: url !== undefined,
        connect: () => clientOf({ ...terminal, folder }, values),
        onLogProblem: ({ message }) =>
          terminal.printError(`บันทึกคำสั่งของ Claude ไม่ได้: ${message}`),
      },
      terminal,
      terminal.untilStopped(),
    );
    return exitCodes.fine;
  },
};

const hostOf = (url: string) => new URL(url).hostname.replace(/^\[|\]$/g, "");
