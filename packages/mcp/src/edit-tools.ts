import { editMock, editPreset, removeMock, removePreset } from "@mockvia/edits";
import {
  idSchema,
  type Matcher,
  type MockFile,
  matcherSchema,
  mockFileSchema,
  nonEmptyString,
  responseSchema,
} from "@mockvia/schema";
import { z } from "zod";
import { mockIn, refuse } from "./problems.js";
import type { Changed, Project } from "./project.js";
import type { RunningServer } from "./running.js";
import { defineTool, type Tool } from "./tool.js";

const mockId = idSchema.describe("id ของ mock");
const matcherId = idSchema.describe("id ของ matcher ใน mock นี้");
const responseId = idSchema.describe("id ของ response ใน mock นี้");
const { method, url, graphql, websocket, order, state } = mockFileSchema.shape;

type Filled<Item> = {
  [Key in keyof Item]: Exclude<Item[Key], null>;
};

function withoutEmpty<Item extends object>(item: Item): Filled<Item> {
  return Object.fromEntries(
    Object.entries(item).filter(
      ([, value]) => value !== undefined && value !== null,
    ),
  ) as Filled<Item>;
}

function matcherAt({ id, matchers = [] }: MockFile, wanted: string): number {
  const index = matchers.findIndex((matcher) => matcher.id === wanted);
  if (index >= 0) return index;
  const known = matchers.map((matcher) => matcher.id).join(", ") || "-";
  throw refuse(`mock "${id}" ไม่มี matcher "${wanted}" ที่มีคือ ${known}`);
}

function putMatcher(mock: MockFile, matcher: Matcher, before?: string) {
  const { matchers = [] } = mock;
  const index = matchers.findIndex(({ id }) => id === matcher.id);
  if (before === undefined) {
    return index < 0 ? [...matchers, matcher] : matchers.with(index, matcher);
  }
  if (before === matcher.id) throw refuse("before ต้องเป็น matcher ตัวอื่น");
  const others = matchers.filter(({ id }) => id !== matcher.id);
  const place = matcherAt({ ...mock, matchers: others }, before);
  return others.toSpliced(place, 0, matcher);
}

function withoutResponse(mock: MockFile, response: string): MockFile {
  if (!Object.hasOwn(mock.responses, response)) {
    throw refuse(`mock "${mock.id}" ไม่มี response "${response}"`);
  }
  const wires = [
    ...(mock.matchers ?? [])
      .filter((matcher) => matcher.response === response)
      .map(({ id }) => id),
    ...(mock.default === response ? ["default"] : []),
    ...(mock.websocket?.connect === response ? ["websocket.connect"] : []),
  ];
  if (wires.length > 0) {
    throw refuse(
      `ลบ response "${response}" ไม่ได้ เพราะยังมีเส้นจาก ${wires.join(", ")} ให้ย้ายเส้นด้วย connect_wire หรือ update_mock ก่อน`,
    );
  }
  const { [response]: _removed, ...responses } = mock.responses;
  return { ...mock, responses };
}

function connect(
  mock: MockFile,
  matcher: string | null,
  response: string | null,
): MockFile {
  if (matcher === null) return withoutEmpty({ ...mock, default: response });
  const { matchers = [] } = mock;
  const index = matcherAt(mock, matcher);
  const wired = withoutEmpty({ ...matchers[index], response }) as Matcher;
  return { ...mock, matchers: matchers.with(index, wired) };
}

export function editTools(project: Project, server: RunningServer): Tool[] {
  const tell = async ({ diff, warnings }: Changed): Promise<string> => {
    if (diff === "") return "ไม่มีอะไรเปลี่ยน ไฟล์เป็นแบบนี้อยู่แล้ว";
    return [
      diff.trimEnd(),
      ...warnings.map((warning) => `คำเตือน: ${warning}`),
      await server.takeChanges(),
    ].join("\n\n");
  };
  const edit = async (
    id: string,
    next: (mock: MockFile) => MockFile,
    newId = id,
  ) =>
    tell(
      await project.change([id, newId], async (loaded) => {
        const base = mockIn(loaded.mocks, id);
        await editMock(loaded, { mock: next(base), base });
      }),
    );

  return [
    defineTool({
      name: "create_mock",
      description:
        'สร้าง mock ใหม่ทั้งตัวในครั้งเดียว: method, url, responses, matchers ที่โยงไป response ด้วย id และ default เมื่อไม่มี matcher ไหนตรง เช่น matcher { id: "right", body: { fields: { username: "user" } }, response: "ok" } ถ้าเป็น GraphQL ให้ใส่ graphql เช่น { type: "query", operation: "GetUser" } หนึ่ง mock ต่อหนึ่ง operation ใช้ method POST และจับคู่ตัวแปรด้วย body.fields ชื่อ variables.<ชื่อ> ถ้าเป็น WebSocket ให้ใช้ method GET และใส่ websocket: { connect: "<response ที่ส่งเมื่อเชื่อมต่อ>" } response มี messages เช่น [{ body: { status: "paid" }, delayMs: 2000 }] แทน status และ body ส่วน matcher ตรวจข้อความที่ได้รับ หรือตรวจตอนเชื่อมต่อถ้าใส่ when: "connect"',
      input: mockFileSchema.omit({ schemaVersion: true }),
      run: async (mock) =>
        tell(
          await project.change([mock.id], (loaded) =>
            editMock(loaded, { mock, base: null }),
          ),
        ),
    }),
    defineTool({
      name: "update_mock",
      description:
        "แก้ method, url, graphql, websocket, order, store หรือเปลี่ยน id ของ mock ใส่เฉพาะค่าที่จะเปลี่ยน แก้ response, matcher และเส้นด้วย tool อื่น",
      input: z.strictObject({
        mock: mockId,
        newId: idSchema.optional().describe("id ใหม่ ชื่อไฟล์และ preset เปลี่ยนตาม"),
        method: method.optional(),
        url: url.optional(),
        graphql: graphql.unwrap().nullable().optional(),
        websocket: websocket.unwrap().nullable().optional(),
        order: order.unwrap().nullable().optional(),
        state: state.unwrap().nullable().optional(),
      }),
      run: ({ mock: id, newId = id, ...changes }) =>
        edit(
          id,
          (mock) =>
            withoutEmpty({ ...mock, ...changes, id: newId }) as MockFile,
          newId,
        ),
    }),
    defineTool({
      name: "save_response",
      description:
        "เพิ่ม response ใน mock หรือแทน response เดิมที่ id ตรงกันทั้งตัว ถ้าแก้ของเดิมให้อ่านด้วย get_mock แล้วส่งมาครบทุกค่า",
      input: z.strictObject({
        mock: mockId,
        id: responseId,
        response: responseSchema,
      }),
      run: ({ mock: id, id: name, response }) =>
        edit(id, (mock) => ({
          ...mock,
          responses: { ...mock.responses, [name]: response },
        })),
    }),
    defineTool({
      name: "save_matcher",
      description:
        "เพิ่ม matcher ใน mock หรือแทน matcher เดิมที่ id ตรงกันทั้งตัว ตรวจจากบนลงล่าง ตัวแรกที่ตรงชนะ ตัวที่เจาะจงกว่าจึงต้องอยู่ก่อน",
      input: z.strictObject({
        mock: mockId,
        matcher: matcherSchema,
        before: idSchema
          .optional()
          .describe("วางก่อน matcher นี้ ไม่ใส่คืออยู่ที่เดิม หรือท้ายสุดถ้าเป็นตัวใหม่"),
      }),
      run: ({ mock: id, matcher, before }) =>
        edit(id, (mock) => ({
          ...mock,
          matchers: putMatcher(mock, matcher, before),
        })),
    }),
    defineTool({
      name: "connect_wire",
      description:
        "โยงเส้นจาก matcher ไป response ใน mock เดียวกัน หรือตั้ง default response ด้วย matcher เป็น null ส่วน response ที่ส่งเมื่อเชื่อมต่อ WebSocket ตั้งด้วย update_mock",
      input: z.strictObject({
        mock: mockId,
        matcher: matcherId.nullable().describe("null คือ default"),
        response: responseId.nullable().describe("null คือเอาเส้นออก"),
      }),
      run: ({ mock: id, matcher, response }) =>
        edit(id, (mock) => connect(mock, matcher, response)),
    }),
    defineTool({
      name: "delete_response",
      description: "ลบ response ที่ไม่มีเส้นโยงมาแล้ว preset ที่ใช้อยู่ถูกแก้ตาม",
      input: z.strictObject({ mock: mockId, response: responseId }),
      isDestructive: true,
      run: ({ mock: id, response }) =>
        edit(id, (mock) => withoutResponse(mock, response)),
    }),
    defineTool({
      name: "delete_matcher",
      description: "ลบ matcher และเส้นของมัน response ยังอยู่",
      input: z.strictObject({ mock: mockId, matcher: matcherId }),
      isDestructive: true,
      run: ({ mock: id, matcher }) =>
        edit(id, (mock) => ({
          ...mock,
          matchers: (mock.matchers ?? []).toSpliced(
            matcherAt(mock, matcher),
            1,
          ),
        })),
    }),
    defineTool({
      name: "delete_mock",
      description: "ลบ mock ทั้งตัวพร้อมไฟล์ และเอาออกจาก preset",
      input: z.strictObject({ mock: mockId }),
      isDestructive: true,
      run: async ({ mock: id }) =>
        tell(
          await project.change([id], (loaded) => {
            mockIn(loaded.mocks, id);
            return removeMock(loaded, id);
          }),
        ),
    }),
    defineTool({
      name: "save_preset",
      description:
        "สร้างหรือแทน preset ที่บังคับ response ของหลาย mock พร้อมกัน ใช้ด้วย apply_preset",
      input: z.strictObject({
        name: nonEmptyString,
        overrides: z
          .record(idSchema, idSchema)
          .describe("mock id: response id ใส่ครบทุก mock ที่ต้องการ"),
      }),
      run: async ({ name, overrides }) =>
        tell(
          await project.change([], (loaded) => {
            const { presets = {} } = loaded.project;
            const previousName = Object.hasOwn(presets, name) ? name : null;
            return editPreset(loaded, { name, previousName, overrides });
          }),
        ),
    }),
    defineTool({
      name: "delete_preset",
      description: "ลบ preset ออกจาก project",
      input: z.strictObject({ name: nonEmptyString }),
      isDestructive: true,
      run: async ({ name }) =>
        tell(
          await project.change([], (loaded) => {
            if (!Object.hasOwn(loaded.project.presets ?? {}, name)) {
              throw refuse(`ไม่มี preset "${name}"`);
            }
            return removePreset(loaded, name);
          }),
        ),
    }),
  ];
}
