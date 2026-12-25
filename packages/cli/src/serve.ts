import { resolve } from "node:path";
import { startControlApi } from "@mockvia/control-api";
import { type ReloadEvent, startProject } from "@mockvia/engine";
import {
  type Diagnostic,
  defaultControlPort,
  defaultPort,
} from "@mockvia/schema";
import manifest from "../package.json" with { type: "json" };
import { type Command, exitCodes, readArgs, refuse } from "./command.js";
import { placeOf } from "./problems.js";

const help = `ใช้งาน: mockvia serve [โฟลเดอร์ project] [ตัวเลือก]

เปิด mock server และ control API โดยไม่ต้องเปิดแอป ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน
แก้ไฟล์ใน project แล้วใช้ได้ทันที กด Ctrl+C เพื่อหยุด

ตัวเลือก:
  --port <เลข>           port ของ mock server แทนที่ตั้งไว้ใน mockvia.yaml (${defaultPort})
  --control-port <เลข>   port ของ control API แทนที่ตั้งไว้ใน mockvia.yaml (${defaultControlPort})

port 0 คือให้ระบบเลือก port ที่ว่าง`;

function portOf(name: string, text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  if (!/^\d{1,5}$/.test(text) || Number(text) > 65535) {
    throw refuse(`--${name} ต้องเป็นเลข 0 ถึง 65535`);
  }
  return Number(text);
}

export const serve: Command = {
  summary: "เปิด mock server และ control API",
  help,
  async run(args, { folder, print, printError, untilStopped }) {
    const { positionals, values } = readArgs(args, help, {
      most: 1,
      options: {
        port: { type: "string" },
        "control-port": { type: "string" },
      },
    });
    const port = portOf("port", values.port);
    const controlPort = portOf("control-port", values["control-port"]);
    let problems: readonly Diagnostic[] = [];
    const tell = (list: readonly Diagnostic[]) => {
      for (const problem of list) printError(placeOf(problem));
    };
    const onReload = (event: ReloadEvent) => {
      if (event.type === "failed") {
        problems = event.errors;
        printError("ใช้ไฟล์ที่แก้ล่าสุดไม่ได้ ยังใช้ mock ชุดก่อนหน้า");
        tell(problems);
        return;
      }
      problems = [];
      print("โหลดไฟล์ใหม่แล้ว");
      tell(event.warnings);
    };
    const server = await startProject(resolve(folder, positionals[0] ?? "."), {
      ...(port !== undefined && { port }),
      onReload,
    });
    try {
      const { engine, url } = server;
      const control = await startControlApi(
        {
          engine,
          mockServer: { url, port: server.port },
          version: manifest.version,
          problems: () => problems,
        },
        controlPort,
      );
      try {
        tell(server.warnings);
        print(`${engine.project.name}: ${engine.mocks.length} mock`);
        print(`Mock server   ${url}`);
        print(`Control API   ${control.url}`);
        await untilStopped();
      } finally {
        await control.close();
      }
    } finally {
      await server.close();
    }
    return exitCodes.fine;
  },
};
