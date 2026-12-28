import { ControlClient } from "@mockvia/control-client";
import { defaultControlPort } from "@mockvia/schema";
import { readProjectFile } from "@mockvia/schema/project-folder";
import {
  type Command,
  exitCodes,
  readArgs,
  refuse,
  type Terminal,
} from "./command.js";

export const controlOptions = {
  url: { type: "string" },
  session: { type: "string" },
} as const;

export const controlHelp = `  --session <ชื่อ>   สั่งเฉพาะ session นี้ ไม่ใส่คือค่ากลาง
  --url <URL>      control API ที่จะสั่ง ไม่ใส่คือ controlPort ใน mockvia.yaml ของโฟลเดอร์นี้ หรือ port ${defaultControlPort}`;

export async function clientOf(
  { folder }: Terminal,
  { url, session }: { url?: string | undefined; session?: string | undefined },
): Promise<ControlClient> {
  if (url !== undefined) {
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) {
      throw refuse(
        `--url ต้องเป็น URL เช่น http://127.0.0.1:${defaultControlPort}`,
      );
    }
    return new ControlClient(url, session);
  }
  const project = await readProjectFile(folder);
  const port = project?.controlPort ?? defaultControlPort;
  return new ControlClient(`http://127.0.0.1:${port}`, session);
}

interface ControlCommand {
  usage: string;
  summary: string;
  least?: number;
  most: number;
  act(client: ControlClient, values: readonly string[]): Promise<string>;
}

function controlCommand({
  usage,
  summary,
  least,
  most,
  act,
}: ControlCommand): Command {
  const help = `ใช้งาน: mockvia ${usage} [ตัวเลือก]

${summary} ของ mock server ที่กำลังทำงาน

ตัวเลือก:
${controlHelp}`;
  return {
    summary,
    help,
    async run(args, terminal) {
      const { positionals, values } = readArgs(args, help, {
        ...(least !== undefined && { least }),
        most,
        options: controlOptions,
      });
      const client = await clientOf(terminal, values);
      const done = await act(client, positionals);
      terminal.print(
        client.session === undefined
          ? done
          : `session ${client.session}: ${done}`,
      );
      return exitCodes.fine;
    },
  };
}

export const override = controlCommand({
  usage: "override <mock> <response>",
  summary: "บังคับให้ mock ตอบ response ที่เลือก",
  least: 2,
  most: 2,
  act: async (client, [mock = "", response = ""]) => {
    await client.setOverride(mock, response);
    return `${mock} ตอบ ${response} ทุก request จนกว่าจะ reset`;
  },
});

export const presetApply = controlCommand({
  usage: "preset apply <ชื่อ>",
  summary: "บังคับหลาย mock พร้อมกันด้วย preset",
  least: 1,
  most: 1,
  act: async (client, [name = ""]) => {
    const { overrides } = await client.applyPreset(name);
    const forced = Object.entries(overrides).map(
      ([mock, response]) => `  ${mock} → ${response}`,
    );
    return [`ใช้ preset ${name} แล้ว`, ...forced].join("\n");
  },
});

export const reset = controlCommand({
  usage: "reset",
  summary: "ยกเลิก override ทุกตัว",
  most: 0,
  act: async (client) => {
    await client.reset();
    return "ทุก mock กลับไปใช้ matcher แล้ว";
  },
});

export const stateReset = controlCommand({
  usage: "state reset [store]",
  summary: "คืนค่าตั้งต้นของทุก store หรือ store เดียว",
  most: 1,
  act: async (client, [name]) => {
    await client.resetState(name);
    return name === undefined
      ? "ทุก store กลับไปเป็นค่าตั้งต้นแล้ว"
      : `store ${name} กลับไปเป็นค่าตั้งต้นแล้ว`;
  },
});
