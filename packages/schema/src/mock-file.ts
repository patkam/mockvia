import { z } from "zod";
import {
  idSchema,
  mockVersionSchema,
  nonEmptyString,
  regexSchema,
} from "./common.js";
import { fakeLocales } from "./fake.js";
import { fieldPathProblem } from "./field-path.js";
import { repeatProblems } from "./repeat.js";
import { templateProblem, templateTexts } from "./template.js";
import { urlPathProblem } from "./url-path.js";

export const methods = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
  "ANY",
] as const;

export const faults = ["timeout", "reset", "empty"] as const;
export const messageFaults = ["timeout", "reset"] as const;
export const defaultCloseCode = 1000;

const longestDelayMs = 2 ** 31 - 1;
const reservedByWindows = /^(con|prn|aux|nul|(com|lpt)[1-9])$/;
const headerName = /^[!#$%&'*+.^_`|~\w-]+$/;
export const headerText = /^[\t\x20-\x7e\x80-\xff]*$/;
const sampleTemplate = "{{params.id}}";

const mockIdSchema = idSchema.refine(
  (id) => !reservedByWindows.test(id),
  "ใช้ชื่อนี้ไม่ได้ เพราะ Windows ห้ามใช้เป็นชื่อไฟล์",
);

const urlSchema = z.union(
  [
    z.string().superRefine((path, context) => {
      const problem = urlPathProblem(path);
      if (problem) context.addIssue({ code: "custom", message: problem });
    }),
    regexSchema,
  ],
  { error: 'ต้องเป็น path เช่น /orders/:id หรือ { regex: "^/orders/\\\\d+$" }' },
);

function checkTemplates(value: unknown, context: z.RefinementCtx): void {
  for (const { path, text } of templateTexts(value)) {
    const message = templateProblem(text);
    if (message) context.addIssue({ code: "custom", path, message });
  }
  for (const { path, message } of repeatProblems(value)) {
    context.addIssue({ code: "custom", path, message });
  }
}

const templateSchema = nonEmptyString.superRefine(checkTemplates);

const headerValueSchema = z
  .string()
  .regex(headerText, "ค่าของ header ใช้ภาษาไทยหรือขึ้นบรรทัดใหม่ไม่ได้")
  .superRefine(checkTemplates);

export const headerNameSchema = z
  .string()
  .regex(headerName, "ชื่อ header ใช้ไม่ได้ เช่น X-Request-Id");

const headersSchema = z.record(
  headerNameSchema,
  z.union([headerValueSchema, z.array(headerValueSchema).min(1)], {
    error: 'ต้องเป็นข้อความหรือรายการข้อความ ตัวเลขให้ครอบด้วย "..."',
  }),
);

const labelSchema = z.strictObject({
  th: nonEmptyString.optional(),
  en: nonEmptyString.optional(),
});

const jsonSchema = z.json().superRefine(checkTemplates);

const stateUpdateSchema = z.strictObject({
  key: templateSchema.describe(`key ของรายการ เช่น ${sampleTemplate}`),
  value: jsonSchema
    .optional()
    .describe("field ที่จะเขียนทับในรายการเดิม ไม่ใส่คือ body ของ request"),
});

const stateActionSchema = z
  .strictObject({
    add: jsonSchema
      .optional()
      .describe('รายการที่จะเพิ่ม เช่น "{{body}}" หรือ object ที่มี template'),
    update: stateUpdateSchema.optional(),
    remove: templateSchema
      .optional()
      .describe(`key ของรายการที่จะลบ เช่น ${sampleTemplate}`),
    clear: z.literal(true).optional().describe("ลบทุกรายการ"),
  })
  .refine(
    (action) => Object.keys(action).length === 1,
    "ต้องมีหนึ่งอย่างจาก add, update, remove, clear",
  );

const noteSchema = z.record(nonEmptyString, nonEmptyString);

const responseFakeSchema = z.strictObject({
  locale: z
    .enum(fakeLocales)
    .optional()
    .describe("ภาษาของ {{fake.*}} ใน response นี้ ไม่ใส่คือตาม project"),
});

const delaySchema = z.int().min(0).max(longestDelayMs).optional();

const longestCloseReason = 123;

export function isCloseCode(code: number): boolean {
  return (
    (code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code)) ||
    (code >= 3000 && code <= 4999)
  );
}

export const closeSchema = z.strictObject({
  code: z
    .int()
    .refine(isCloseCode, "ใช้ได้เฉพาะ 1000-1003, 1007-1014 และ 3000-4999")
    .optional()
    .describe(`close code ไม่ใส่คือ ${defaultCloseCode}`),
  reason: z
    .string()
    .refine(
      (text) => new TextEncoder().encode(text).length <= longestCloseReason,
      `ยาวได้ไม่เกิน ${longestCloseReason} ไบต์ ภาษาไทยใช้ตัวละ 3 ไบต์`,
    )
    .optional()
    .describe("เหตุผลที่ส่งไปพร้อม close code"),
});

const messageKinds = ["body", "close", "fault"] as const;

export const messageSchema = z
  .strictObject({
    body: jsonSchema
      .optional()
      .describe(
        "ข้อความที่ส่ง JSON หรือข้อความธรรมดา ใส่ template เช่น {{body.id}} จากข้อความที่ได้รับได้",
      ),
    close: closeSchema.optional().describe("ปิดการเชื่อมต่อด้วย close code"),
    fault: z
      .enum(messageFaults)
      .optional()
      .describe("reset ตัดการเชื่อมต่อทันที, timeout หยุดตอบแต่ยังเชื่อมต่ออยู่"),
    delayMs: delaySchema.describe("หน่วงเวลาก่อนรายการนี้ เป็นมิลลิวินาที"),
  })
  .refine(
    (message) =>
      messageKinds.filter((kind) => message[kind] !== undefined).length === 1,
    "ต้องมีหนึ่งอย่างจาก body, close, fault",
  );

const messagesSchema = z
  .array(messageSchema)
  .min(1)
  .superRefine((messages, context) => {
    for (const [index, { body }] of messages.slice(0, -1).entries()) {
      if (body !== undefined) continue;
      const message = "ต้องอยู่ท้ายสุด เพราะหลังจากนี้จะไม่ส่งอะไรอีก";
      context.addIssue({ code: "custom", path: [index], message });
    }
  });

const responseShape = z.strictObject({
  label: labelSchema.optional().describe("ชื่อที่แสดงในแอป"),
  status: z
    .int()
    .min(200)
    .max(599)
    .optional()
    .describe("HTTP status ไม่ใส่คือ 200"),
  headers: headersSchema.optional(),
  off: z
    .strictObject({ headers: headersSchema.optional() })
    .optional()
    .describe("header ที่ปิดไว้ เก็บไว้แต่ไม่ถูกใช้"),
  notes: z
    .strictObject({ headers: noteSchema.optional() })
    .optional()
    .describe("คำอธิบายของแต่ละ header"),
  body: jsonSchema
    .optional()
    .describe("JSON หรือข้อความ ใส่ template เช่น {{body.name}} ได้"),
  state: stateActionSchema
    .optional()
    .describe("สิ่งที่ทำกับ store ของ mock ก่อนสร้าง body"),
  resource: idSchema
    .optional()
    .describe("ชื่อ resource ที่ให้คำตอบ แทน status, body และ state"),
  fake: responseFakeSchema
    .optional()
    .describe("ค่าของข้อมูลปลอม {{fake.*}} ใน response นี้"),
  messages: messagesSchema
    .optional()
    .describe("ข้อความที่ส่งตามลำดับ ใช้กับ mock ของ WebSocket เท่านั้น"),
  delayMs: delaySchema.describe("หน่วงเวลาก่อนตอบ เป็นมิลลิวินาที"),
  fault: z
    .enum(faults)
    .optional()
    .describe("timeout ไม่ตอบ, reset ตัดการเชื่อมต่อ, empty ตอบโดยไม่มี body"),
});

const givenByResource = ["status", "body", "state"] as const;

function repeatsInText({ body, headers = {} }: MockResponse): boolean {
  const isJson = Object.entries(headers).some(
    ([name, value]) =>
      name.toLowerCase() === "content-type" && /[/+]json\b/i.test(`${value}`),
  );
  return isJson && typeof body === "string" && /"\$repeat"\s*:/.test(body);
}

export const responseSchema = responseShape.superRefine((response, context) => {
  if (repeatsInText(response)) {
    const message =
      "ใช้ $repeat ใน body ที่เก็บเป็นข้อความไม่ได้ ถ้ามีเลขที่ยาวเกินไปให้ใส่เครื่องหมายคำพูดครอบ";
    context.addIssue({ code: "custom", path: ["body"], message });
  }
  if (response.resource === undefined) return;
  for (const key of givenByResource) {
    if (response[key] === undefined) continue;
    const message = "ใช้พร้อมกับ resource ไม่ได้ เพราะ resource เป็นตัวให้คำตอบ";
    context.addIssue({ code: "custom", path: [key], message });
  }
});

const existsSchema = z.strictObject({
  exists: z.boolean().describe("true คือต้องมี ค่าอะไรก็ได้, false คือต้องไม่มี"),
});

const plainValues = [z.string(), z.number(), z.boolean(), z.null()] as const;

const notSchema = z.strictObject({
  not: z
    .union([...plainValues, regexSchema], {
      error: 'ต้องเป็นค่าเดียวหรือ { regex: "..." }',
    })
    .describe("ตรงเมื่อค่าไม่ใช่ค่านี้ รวมถึงเมื่อไม่มีค่าใน request"),
});

export const conditionValueSchema = z.union(
  [...plainValues, regexSchema, existsSchema, notSchema],
  {
    error: 'ต้องเป็นค่าเดียว, { regex: "..." }, { exists: true } หรือ { not: ... }',
  },
);

const fieldPathSchema = z.string().superRefine((path, context) => {
  const problem = fieldPathProblem(path);
  if (problem) context.addIssue({ code: "custom", message: problem });
});

const fieldsSchema = z.strictObject({
  fields: z
    .record(fieldPathSchema, conditionValueSchema)
    .refine((fields) => Object.keys(fields).length > 0, "ต้องมีอย่างน้อยหนึ่ง field")
    .describe("field ของ JSON ที่ต้องตรงทุกตัว field อื่นไม่นำมาคิด"),
});

const textConditionSchema = z.union(
  [regexSchema, z.strictObject({ not: regexSchema })],
  { error: 'ต้องเป็น { regex: "..." } หรือ { not: { regex: "..." } }' },
);

const conditionSources = ["query", "header", "body"] as const;
const groupKinds = ["all", "any"] as const;

const conditionShape = {
  query: nonEmptyString.optional().describe("ชื่อ query param"),
  header: headerNameSchema.optional().describe("ชื่อ header"),
  body: fieldPathSchema.optional().describe("field ของ body เช่น user.name"),
  is: conditionValueSchema
    .optional()
    .describe("ค่าที่ต้องเป็นของ query, header หรือ body"),
  text: textConditionSchema
    .optional()
    .describe("regex ที่เทียบกับ body ทั้งก้อนที่เป็นข้อความ"),
  off: z.boolean().optional().describe("true คือปิดไว้ เก็บไว้แต่ไม่นำมาคิด"),
  note: nonEmptyString.optional().describe("คำอธิบาย"),
};

type LooseCondition = {
  [Key in keyof typeof conditionShape | (typeof groupKinds)[number]]?: unknown;
};

function checkCondition(
  condition: LooseCondition,
  context: z.RefinementCtx,
): void {
  if (context.issues.length > 0) return;
  const refuse = (message: string, path: string[] = []) =>
    context.addIssue({ code: "custom", path, message });
  const has = (key: keyof LooseCondition) => condition[key] !== undefined;
  const isValue = conditionSources.some(has);
  const isGroup = groupKinds.some(has);
  const kinds = [...conditionSources, "text", ...groupKinds] as const;
  if (kinds.filter(has).length !== 1) {
    refuse("ต้องมีหนึ่งอย่างจาก query, header, body, text, all, any");
  } else if (isValue && !has("is")) {
    refuse("ต้องใส่ is ด้วย เช่น is: vip");
  } else if (!isValue && has("is")) {
    refuse("ใช้ได้กับ query, header และ body เท่านั้น", ["is"]);
  } else if (isGroup && (has("off") || has("note"))) {
    refuse("off และ note ใช้กับเงื่อนไข ไม่ใช่กับกลุ่ม");
  }
}

const tooDeep = z
  .never({ error: "ใช้ตรงนี้ไม่ได้ เพราะซ้อนกลุ่มได้ไม่เกิน 2 ชั้น" })
  .optional();

const innerConditionSchema = z
  .strictObject({ ...conditionShape, all: tooDeep, any: tooDeep })
  .superRefine(checkCondition);

const innerConditionsSchema = z.array(innerConditionSchema).min(1).optional();

const outerConditionSchema = z
  .strictObject({
    ...conditionShape,
    all: innerConditionsSchema.describe("กลุ่มย่อยที่ต้องตรงทุกข้อ"),
    any: innerConditionsSchema.describe("กลุ่มย่อยที่ตรงข้อใดข้อหนึ่งก็พอ"),
  })
  .superRefine(checkCondition);

const outerConditionsSchema = z.array(outerConditionSchema).min(1).optional();

const groupSchema = z
  .strictObject({
    all: outerConditionsSchema.describe("ต้องตรงทุกข้อ"),
    any: outerConditionsSchema.describe("ตรงข้อใดข้อหนึ่งก็พอ"),
  })
  .refine(
    (group) => Object.keys(group).length === 1,
    "ต้องมีหนึ่งอย่างจาก all, any",
  );

const stateConditionSchema = z
  .strictObject({
    empty: z.boolean().optional().describe("store ว่างหรือไม่ว่าง"),
    has: templateSchema
      .optional()
      .describe(`มีรายการที่ key นี้ เช่น ${sampleTemplate}`),
    missing: templateSchema
      .optional()
      .describe(`ไม่มีรายการที่ key นี้ เช่น ${sampleTemplate}`),
  })
  .refine(
    (condition) => Object.keys(condition).length > 0,
    "ต้องมีอย่างน้อยหนึ่งอย่างจาก empty, has, missing",
  );

const offConditionsSchema = z.strictObject({
  query: z.record(nonEmptyString, conditionValueSchema).optional(),
  headers: z.record(headerNameSchema, conditionValueSchema).optional(),
  fields: z.record(fieldPathSchema, conditionValueSchema).optional(),
});

const notesSchema = z.strictObject({
  query: noteSchema.optional(),
  headers: noteSchema.optional(),
  fields: noteSchema.optional(),
});

export const sampleRequestSchema = z.strictObject({
  url: z
    .string()
    .regex(/^\/[^\s#]*$/, "ต้องเป็น path เช่น /orders/101?page=1")
    .optional()
    .describe("path และ query ที่จะส่ง เช่น /orders/101?page=1"),
  body: z.json().optional().describe("body ที่จะส่ง"),
});

const mockCheckSchema = sampleRequestSchema.extend({
  send: z
    .boolean()
    .optional()
    .describe("ให้ส่ง method อื่นนอกจาก GET ไป API จริงตอนตรวจได้"),
});

export const matcherSchema = z.strictObject({
  id: idSchema,
  when: z
    .literal("connect")
    .optional()
    .describe(
      "ใช้กับ mock ของ WebSocket เท่านั้น connect คือตรวจตอนเชื่อมต่อ ไม่ใส่คือตรวจข้อความที่ได้รับ",
    ),
  query: z
    .record(nonEmptyString, conditionValueSchema)
    .optional()
    .describe("query param ที่ต้องตรงทุกตัว param อื่นไม่นำมาคิด"),
  exactQuery: z.boolean().optional().describe("ห้ามมี param อื่นนอกจากใน query"),
  headers: z
    .record(headerNameSchema, conditionValueSchema)
    .optional()
    .describe("header ที่ต้องตรงทุกตัว ชื่อไม่สนตัวพิมพ์เล็กใหญ่"),
  body: z
    .union([fieldsSchema, regexSchema], {
      error: "ต้องมี fields หรือ regex",
    })
    .optional(),
  groups: z
    .array(groupSchema)
    .optional()
    .describe("กลุ่มเงื่อนไข ทุกกลุ่มต้องตรงพร้อมกับเงื่อนไขอื่นของ matcher"),
  state: stateConditionSchema.optional().describe("เงื่อนไขของ store ที่ mock นี้ใช้"),
  response: idSchema.optional().describe("id ของ response ใน mock นี้"),
  off: offConditionsSchema.optional().describe("เงื่อนไขที่ปิดไว้ เก็บไว้แต่ไม่นำมาคิด"),
  notes: notesSchema.optional().describe("คำอธิบายของแต่ละเงื่อนไข"),
  check: sampleRequestSchema
    .optional()
    .describe("request ตัวอย่างของ matcher นี้ ใช้ตอนตรวจกับ API จริง"),
});

export const graphqlTypes = ["query", "mutation"] as const;
export const defaultGraphqlUrl = "/graphql";

const graphqlNameSchema = z
  .string()
  .regex(/^[A-Za-z_]\w*$/, "ต้องเป็นชื่อใน GraphQL เช่น GetUser");

const graphqlSchema = z.strictObject({
  type: z
    .enum(graphqlTypes)
    .optional()
    .describe("ชนิดของ operation ไม่ใส่คือทั้ง query และ mutation"),
  operation: graphqlNameSchema
    .optional()
    .describe("ชื่อ operation ที่หน้าเว็บส่งมา เช่น GetUser"),
  field: graphqlNameSchema
    .optional()
    .describe("field ชั้นบนสุดที่ operation ขอ เช่น user ใช้เมื่อไม่รู้ชื่อ operation"),
});

const websocketSchema = z.strictObject({
  connect: idSchema
    .optional()
    .describe("id ของ response ที่ส่งเมื่อเชื่อมต่อ ถ้าไม่มี matcher ของการเชื่อมต่อที่ตรง"),
});

export const mockFileSchema = z.strictObject({
  schemaVersion: mockVersionSchema.optional(),
  id: mockIdSchema.describe("ต้องตรงกับชื่อไฟล์"),
  method: z.enum(methods),
  url: urlSchema.describe("path, path ที่มี :param, path ที่ลงท้ายด้วย /* หรือ regex"),
  graphql: graphqlSchema
    .optional()
    .describe(
      "ให้ mock นี้ตอบ GraphQL operation ที่ตรงเท่านั้น รับทั้ง POST และ GET ไม่ใส่ค่าข้างในคือทุก operation",
    ),
  websocket: websocketSchema
    .optional()
    .describe("ให้ mock นี้รับการเชื่อมต่อ WebSocket ต้องใช้ method GET"),
  order: z
    .int()
    .optional()
    .describe(
      "ลำดับในรายการ mock น้อยมาก่อน ไม่ใส่คือ 0 ถ้าเท่ากันเรียงตามชื่อไฟล์ ใช้ตัดสินเมื่อ regex หลาย mock ตรงพร้อมกัน",
    ),
  state: idSchema.optional().describe("ชื่อ store ที่ mock นี้อ่านและแก้ได้"),
  default: idSchema
    .optional()
    .describe("id ของ response เมื่อไม่มี matcher ไหนตรง"),
  responses: z.record(idSchema, responseSchema),
  matchers: z
    .array(matcherSchema)
    .optional()
    .describe("ตรวจจากบนลงล่าง ตัวแรกที่ตรงชนะ"),
  check: mockCheckSchema
    .optional()
    .describe("request ตัวอย่างของ default ใช้ตอนตรวจกับ API จริง"),
});

export type GraphqlSettings = z.infer<typeof graphqlSchema>;
export type WebsocketSettings = z.infer<typeof websocketSchema>;
export type SocketMessage = z.infer<typeof messageSchema>;
export type SocketClose = z.infer<typeof closeSchema>;
export type MockFile = z.infer<typeof mockFileSchema>;
export type MockResponse = z.infer<typeof responseShape>;
export type Matcher = z.infer<typeof matcherSchema>;
export type ConditionValue = z.infer<typeof conditionValueSchema>;
export type MatcherGroup = z.infer<typeof groupSchema>;
export type GroupItem = z.infer<typeof outerConditionSchema>;
export type StateAction = z.infer<typeof stateActionSchema>;
export type StateCondition = z.infer<typeof stateConditionSchema>;
export type Method = (typeof methods)[number];
export type Fault = (typeof faults)[number];

export const mockFileKeys = [
  mockFileSchema,
  graphqlSchema,
  websocketSchema,
  responseShape,
  messageSchema,
  closeSchema,
  responseFakeSchema,
  labelSchema,
  matcherSchema,
  offConditionsSchema,
  notesSchema,
  mockCheckSchema,
  fieldsSchema,
  regexSchema,
  existsSchema,
  notSchema,
  outerConditionSchema,
  stateActionSchema,
  stateUpdateSchema,
  stateConditionSchema,
].flatMap((schema) => Object.keys(schema.shape));
