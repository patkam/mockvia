import { ControlClient } from "@mockvia/control-client";
import { localHost, urlOf } from "@mockvia/engine";
import { defaultControlPort } from "@mockvia/schema";
import { readProjectFile } from "@mockvia/schema/project-folder";
import { type Command, exitCodes, readArgs, type Terminal } from "./command.js";
import { Settings } from "./settings.js";

export const controlOptions = {
  url: { type: "string" },
  session: { type: "string" },
  token: { type: "string" },
} as const;

export const controlHelp = `  --session <ชื่อ>   สั่งเฉพาะ session นี้ ไม่ใส่คือค่ากลาง
  --url <URL>      control API ที่จะสั่ง ไม่ใส่คือ controlPort ใน mockvia.yaml ของโฟลเดอร์นี้ หรือ port ${defaultControlPort}
  --token <ข้อความ>  token ของ server ที่จะสั่ง ไม่ใส่คือ MOCKVIA_TOKEN`;

export async function clientOf(
  { folder, env }: Terminal,
  values: {
    url?: string | undefined;
    session?: string | undefined;
    token?: string | undefined;
  },
): Promise<ControlClient> {
  const settings = new Settings({ url: values.url, token: values.token }, env);
  const token = settings.text("token");
  const url = settings.url("url");
  if (url !== undefined) return new ControlClient(url, values.session, token);
  const project = await readProjectFile(folder);
  const host = settings.host() ?? project?.host ?? localHost;
  const port =
    settings.port("control-port") ?? project?.controlPort ?? defaultControlPort;
  return new ControlClient(urlOf(host, port), values.session, token);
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

export const health = controlCommand({
  usage: "health",
  summary: "ดูว่าพร้อมใช้หรือไม่",
  most: 0,
  act: async (client) => {
    const { project, url } = await client.health();
    return `${project} พร้อมใช้ที่ ${url}`;
  },
});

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
