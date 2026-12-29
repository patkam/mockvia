import type {
  ControlClient,
  LogEntry,
  MatchAnswer,
} from "@mockvia/control-client";
import { currentDrifts, readReport } from "@mockvia/drift";
import { type LoggedSocket, MockEngine } from "@mockvia/engine";
import { idSchema, type MockFile } from "@mockvia/schema";
import { z } from "zod";
import { mockIn, placeOf, refuse } from "./problems.js";
import { mockFileOf, type Project } from "./project.js";
import type { RunningServer } from "./running.js";
import { defineTool, noInput, session, type Tool, toJson } from "./tool.js";

const usualEntries = 20;
const mostEntries = 200;
const longestBody = 1000;

function summaryOf(
  {
    id,
    method,
    url,
    graphql,
    websocket,
    matchers = [],
    responses,
    default: fallback,
  }: MockFile,
  resource: string | undefined,
  override: string | null | undefined,
) {
  return {
    id,
    method,
    ...(graphql && { graphql }),
    ...(websocket && { websocket }),
    url,
    responses: Object.entries(responses).map(
      ([name, { label, status = 200, messages = [] }]) => ({
        id: name,
        ...(websocket ? { messages: messages.length } : { status }),
        label,
      }),
    ),
    wires: [
      ...matchers.map((matcher) => ({
        matcher: matcher.id,
        when: matcher.when,
        response: matcher.response ?? null,
      })),
      ...(fallback === undefined
        ? []
        : [{ matcher: "(default)", response: fallback }]),
    ],
    fromResource: resource,
    override: override ?? undefined,
  };
}

type Tried = MatchAnswer["tried"];

function missesIn(tried: Tried) {
  const missed = tried
    .filter(({ matched }) => !matched)
    .map(({ id, mismatches }) => ({
      matcher: id,
      why: mismatches.map(({ part, name, message }) =>
        [part, name, message].filter(Boolean).join(" "),
      ),
    }));
  return missed.length > 0 ? missed : undefined;
}

function shorten(text: string): string | undefined {
  if (text === "") return undefined;
  return text.length > longestBody
    ? `${text.slice(0, longestBody)}… (ดูทั้งหมดด้วย read_log และ id)`
    : text;
}

function socketLineOf({ messages, count, closed }: LoggedSocket) {
  return {
    count,
    closed,
    latest: messages
      .slice(-usualEntries)
      .map(({ body, tried, warnings, time: _time, ...message }) => ({
        ...message,
        text: body && shorten(body.text),
        notMatched: tried && missesIn(tried),
        warnings: warnings.length > 0 ? warnings : undefined,
      })),
  };
}

function lineOf({
  tried,
  websocket,
  body,
  responseBody,
  warnings,
  query: _query,
  path: _path,
  headers: _headers,
  responseHeaders: _responseHeaders,
  ...entry
}: LogEntry) {
  return {
    ...entry,
    body: shorten(body.text),
    responseBody: shorten(responseBody.text),
    websocket: websocket && socketLineOf(websocket),
    notMatched: missesIn(tried),
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

async function readLog(
  client: ControlClient,
  { id, mock, limit }: { id?: number; mock?: string; limit: number },
): Promise<string> {
  const { entries, lastId } = await client.log({
    ...(id !== undefined && { after: id - 1 }),
    ...(mock !== undefined && { route: mock }),
  });
  if (id === undefined) {
    const shown = entries.slice(-limit).map(lineOf);
    return toJson({ lastId, found: entries.length, entries: shown });
  }
  const entry = entries.find((other) => other.id === id);
  if (!entry) throw refuse(`ไม่มี request ${id} ใน log อาจถูกล้างหรือเก่าเกินไป`);
  return toJson(entry);
}

export function readTools(project: Project, server: RunningServer): Tool[] {
  return [
    defineTool({
      name: "list_mocks",
      description:
        "ดู mock ทั้งหมดของ project พร้อม response, เส้นจาก matcher ไป response, preset, store และบอกว่า mock server เปิดอยู่หรือไม่ เริ่มจาก tool นี้",
      input: noInput,
      isReading: true,
      run: async () => {
        const loaded = await project.read();
        const found = await server.find();
        const live = await found.client?.routes();
        const overrides = new Map(
          live?.routes.map(({ id, override }) => [id, override]),
        );
        const owners = new Map(
          loaded.generated.map(({ mock, resource }) => [mock.id, resource]),
        );
        return toJson({
          project: loaded.project.name,
          folder: loaded.folder,
          mockServer: found.client ? found.health.url : found.missing,
          mocks: loaded.mocks.map((mock) =>
            summaryOf(mock, owners.get(mock.id), overrides.get(mock.id)),
          ),
          presets: loaded.project.presets ?? {},
          activePreset: live?.activePreset?.name,
          stores: loaded.stores.map(({ name }) => name),
          warnings: loaded.warnings.map((warning) =>
            placeOf(warning, loaded.folder),
          ),
        });
      },
    }),
    defineTool({
      name: "get_mock",
      description:
        "อ่าน mock หนึ่งตัวทั้งหมด รวมเงื่อนไขของ matcher และ body ของ response ใช้ก่อนแก้",
      input: z.strictObject({ mock: idSchema.describe("id ของ mock") }),
      isReading: true,
      run: async ({ mock: id }) => {
        const { mocks, generated } = await project.read();
        const mock = mockIn(mocks, id);
        const owner = generated.find((route) => route.mock.id === id);
        return toJson({
          ...(owner
            ? { fromResource: owner.resource }
            : { file: mockFileOf(id) }),
          mock,
        });
      },
    }),
    defineTool({
      name: "match_request",
      description:
        "ถามว่า request นี้จะได้ mock, matcher และ response ไหน พร้อมเหตุผลของ matcher ที่ไม่ตรง โดยไม่ส่ง request จริง ใช้ตรวจหลังสร้างหรือแก้ mock",
      input: z.strictObject({
        websocket: z
          .enum(["connect", "message"])
          .optional()
          .describe(
            "ถาม mock ของ WebSocket ตอนเชื่อมต่อ หรือเมื่อหน้าเว็บส่งข้อความใน body ใช้ method GET",
          ),
        method: z.string().min(1).describe("เช่น POST"),
        url: z.string().min(1).describe("path พร้อม query เช่น /users?name=xxx"),
        headers: z.record(z.string(), z.string()).optional(),
        body: z.json().optional().describe("JSON หรือข้อความที่ส่งตามนั้น"),
        session,
      }),
      isReading: true,
      run: async ({
        websocket,
        method,
        url,
        headers = {},
        body,
        session: name,
      }) => {
        const isText = typeof body === "string";
        const hasType = Object.keys(headers).some((header) =>
          /^content-type$/i.test(header),
        );
        const request = {
          ...(websocket && { websocket }),
          method: method.toUpperCase(),
          url,
          headers: {
            ...(body !== undefined &&
              !hasType &&
              !websocket && {
                "content-type": isText ? "text/plain" : "application/json",
              }),
            ...headers,
          },
          ...(body !== undefined && {
            body: isText ? body : JSON.stringify(body),
          }),
        };
        const { client } = await server.find(name);
        const answer = client
          ? await client.match(request)
          : matchFiles(new MockEngine(await project.read()), request);
        const { tried, outcome, forwarded, params, ...chosen } = answer;
        return toJson({
          outcome: forwarded ? "proxy" : outcome,
          ...chosen,
          params: Object.keys(params).length > 0 ? params : undefined,
          notMatched: missesIn(tried),
          checkedWith: client
            ? "mock server ที่เปิดอยู่ รวม override และ state"
            : "ไฟล์ของ project เพราะ mock server ไม่ได้เปิด จึงไม่รวม override และใช้ state ตั้งต้น",
        });
      },
    }),
    defineTool({
      name: "read_log",
      description:
        "ดู request ล่าสุดที่เข้ามาที่ mock server ว่าได้ mock, matcher และ response ไหน ใส่ id เพื่อดู request เดียวแบบเต็มรวม header",
      input: z.strictObject({
        id: z.int().min(1).optional().describe("id ของ request ที่จะดูแบบเต็ม"),
        mock: idSchema.optional().describe("ดูเฉพาะ mock นี้"),
        limit: z.int().min(1).max(mostEntries).default(usualEntries),
        session,
      }),
      isReading: true,
      run: async ({ session: name, ...wanted }) =>
        readLog(await server.client(name), wanted),
    }),
    defineTool({
      name: "get_coverage",
      description:
        "ดูว่าเส้นไหนจาก matcher ไป response มี request วิ่งผ่านแล้วกี่ครั้ง และเส้นไหนยังไม่เคยถูกใช้",
      input: z.strictObject({ session }),
      isReading: true,
      run: async ({ session: name }) =>
        toJson(await (await server.client(name)).coverage()),
    }),
    defineTool({
      name: "read_state",
      description:
        "ดูรายการที่ mock server จำไว้ใน store เช่น ของในตะกร้าหลัง POST /cart ดูชื่อ store ได้จาก list_mocks",
      input: z.strictObject({ store: z.string().min(1), session }),
      isReading: true,
      run: async ({ store, session: name }) =>
        toJson(await (await server.client(name)).readState(store)),
    }),
    defineTool({
      name: "read_drift",
      description:
        "ดูผลตรวจล่าสุดว่า response ของ mock ยังตรงกับ OpenAPI หรือ API จริงไหม ไม่ได้ตรวจใหม่",
      input: noInput,
      isReading: true,
      run: async () => {
        const { folder, mocks } = await project.read();
        return describeDrifts(currentDrifts(await readReport(folder), mocks));
      },
    }),
  ];
}

function matchFiles(
  engine: MockEngine,
  request: Parameters<MockEngine["match"]>[0],
): MatchAnswer {
  return {
    ...engine.match(request),
    forwarded: engine.toForward(request) !== undefined,
  };
}

export function describeDrifts(
  drifts: ReturnType<typeof currentDrifts>,
): string {
  if (drifts.length === 0) {
    return "ยังไม่มีผลตรวจ ให้ตรวจด้วย check_drift หรือในหน้า Mock ที่เก่าแล้วของแอป";
  }
  const of = (result: string) =>
    drifts
      .filter(({ check }) => check.result === result)
      .map(({ check: { result: _result, changes, ...check }, ...drift }) => ({
        ...drift,
        ...check,
        changes: changes.length > 0 ? changes : undefined,
      }));
  return toJson({
    same: of("same").length,
    changed: of("changed"),
    unchecked: of("unchecked"),
  });
}
