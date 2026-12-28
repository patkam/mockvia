import { resolve } from "node:path";
import {
  checkExposure,
  type Reloaded,
  startControlApi,
} from "@mockvia/control-api";
import {
  isLoopback,
  type ProjectServer,
  type ReloadEvent,
  startProject,
} from "@mockvia/engine";
import {
  type Diagnostic,
  defaultControlPort,
  defaultPort,
} from "@mockvia/schema";
import { readProjectFile } from "@mockvia/schema/project-folder";
import manifest from "../package.json" with { type: "json" };
import {
  type Command,
  exitCodes,
  readArgs,
  refuse,
  type Terminal,
} from "./command.js";
import { type GitSource, openGit } from "./git-source.js";
import { placeOf } from "./problems.js";
import { gitTokenName, Settings } from "./settings.js";

const help = `ใช้งาน: mockvia serve [โฟลเดอร์ project] [ตัวเลือก]

เปิด mock server และ control API โดยไม่ต้องเปิดแอป ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน
แก้ไฟล์ใน project แล้วใช้ได้ทันที กด Ctrl+C เพื่อหยุด

เปิดจากไฟล์ db.json แบบ json-server โดยไม่ต้องมี project:
  --resource <ไฟล์>      สร้าง API ที่เพิ่ม แก้ ลบ ค้นหาได้จากไฟล์นี้ ข้อมูลกลับเป็นค่าในไฟล์ทุกครั้งที่เปิดใหม่

ตัวเลือก:
  --port <เลข>           port ของ mock server แทนที่ตั้งไว้ใน mockvia.yaml (${defaultPort})
  --control-port <เลข>   port ของ control API แทนที่ตั้งไว้ใน mockvia.yaml (${defaultControlPort})
  --cors <origin,...>    เว็บที่เรียก mock ได้ หรือ true คือทุกเว็บ, false คือไม่ใส่ header CORS

port 0 คือให้ระบบเลือก port ที่ว่าง

เปิดให้เครื่องอื่นเข้าได้:
  --host <ที่อยู่>          0.0.0.0 คือรับจากทุกเครื่อง ต้องตั้ง --token ด้วย (127.0.0.1)
  --token <ข้อความ>      ผู้ที่เรียก control API ต้องส่ง Authorization: Bearer <token>
  --mock-token <ข้อความ> ผู้ที่เรียก mock ต้องส่ง header X-Mockvia-Token
  --read-only            ไม่ให้ใครเปลี่ยน override, state, log และ coverage ผ่าน control API
  --public-url <URL>     URL ของ mock server ที่คนอื่นใช้ เมื่ออยู่หลัง reverse proxy

โหลด project จาก git แทนโฟลเดอร์ในเครื่อง ดึงใหม่ด้วย POST /__mockvia/reload:
  --git-url <URL>        repo ที่มี project repo ส่วนตัวให้ใส่ token ใน ${gitTokenName}
  --git-branch <ชื่อ>     ไม่ใส่คือ branch หลักของ repo
  --git-folder <path>    โฟลเดอร์ของ project ใน repo

ทุกตัวเลือกตั้งด้วย environment variable ได้ เช่น --control-port คือ MOCKVIA_CONTROL_PORT`;

const text = { type: "string" } as const;
const options = {
  port: text,
  "control-port": text,
  cors: text,
  host: text,
  token: text,
  "mock-token": text,
  "read-only": { type: "boolean" },
  "public-url": text,
  resource: text,
  "git-url": text,
  "git-branch": text,
  "git-folder": text,
} as const;

async function openSource(
  settings: Settings,
  { env }: Terminal,
  folder: string | undefined,
): Promise<GitSource | undefined> {
  const url = settings.text("git-url");
  if (url === undefined) return undefined;
  if (folder !== undefined) {
    throw refuse("เปิดจาก git แล้วใส่โฟลเดอร์อีกไม่ได้ ให้ใช้ --git-folder");
  }
  return openGit({
    url,
    branch: settings.text("git-branch"),
    folder: settings.text("git-folder"),
    token: env[gitTokenName]?.trim() || undefined,
  });
}

function openResource(
  settings: Settings,
  terminal: Terminal,
  folder: string | undefined,
): string | undefined {
  const file = settings.text("resource");
  if (file === undefined) return undefined;
  if (folder !== undefined || settings.text("git-url") !== undefined) {
    throw refuse("เปิดด้วย --resource แล้วใส่โฟลเดอร์หรือ --git-url อีกไม่ได้");
  }
  return resolve(terminal.folder, file);
}

function urlsOf({ engine }: ProjectServer): string[] {
  const [resource] = engine.loaded.resources;
  return Object.keys(resource?.seed ?? {}).map((name) => `/${name}`);
}

function reloading(
  server: ProjectServer,
  source: GitSource | undefined,
): () => Promise<Reloaded> {
  let last: Promise<unknown> = Promise.resolve();
  const reload = async () => {
    await source?.pull();
    const warnings = await server.reload();
    return { warnings, ...(source && { commit: source.commit }) };
  };
  return () => {
    const running = last.then(reload);
    last = running.catch(() => undefined);
    return running;
  };
}

export const serve: Command = {
  summary: "เปิด mock server และ control API",
  help,
  async run(args, terminal) {
    const { print, printError, untilStopped, env } = terminal;
    const { positionals, values } = readArgs(args, help, { most: 1, options });
    const settings = new Settings(values, env);
    const port = settings.port("port");
    const controlPort = settings.port("control-port");
    const cors = settings.cors();
    const token = settings.token("token");
    const mockToken = settings.token("mock-token");
    const readOnly = settings.isOn("read-only");
    const publicUrl = settings.url("public-url");
    const givenHost = settings.host();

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

    const closers: (() => Promise<void>)[] = [];
    try {
      if (givenHost !== undefined) checkExposure({ host: givenHost, token });
      const resource = openResource(settings, terminal, positionals[0]);
      const source = await openSource(settings, terminal, positionals[0]);
      if (source) closers.push(source.remove);
      const folder =
        source?.folder ?? resolve(terminal.folder, positionals[0] ?? ".");
      const project =
        resource === undefined ? await readProjectFile(folder) : undefined;
      const host = givenHost ?? project?.host;
      checkExposure({ host, token });
      const server = await startProject(
        resource === undefined ? folder : { resource },
        {
          settings: {
            ...(port !== undefined && { port }),
            ...(controlPort !== undefined && { controlPort }),
            ...(cors !== undefined && { cors }),
          },
          host,
          token: mockToken,
          isWatched: source === undefined,
          onReload,
        },
      );
      closers.push(server.close);
      const { engine, url } = server;
      const control = await startControlApi(
        {
          engine,
          mockServer: server,
          publicUrl,
          version: manifest.version,
          problems: () => problems,
          reload: reloading(server, source),
        },
        undefined,
        { host, token, readOnly },
      );
      closers.push(control.close);
      tell(server.warnings);
      print(`${engine.project.name}: ${engine.mocks.length} mock`);
      if (source) print(`Commit        ${source.commit}`);
      print(`Mock server   ${publicUrl ?? url}`);
      if (resource !== undefined) {
        for (const path of urlsOf(server)) {
          print(`              ${publicUrl ?? url}${path}`);
        }
      }
      print(`Control API   ${control.url}`);
      if (host !== undefined && !isLoopback(host)) {
        print(`เครื่องอื่นเข้าได้ที่ host ${host} control API ต้องใช้ token`);
      }
      if (readOnly) print("control API เป็นแบบอ่านอย่างเดียว");
      await untilStopped();
    } finally {
      for (const close of closers.reverse()) await close();
    }
    return exitCodes.fine;
  },
};
