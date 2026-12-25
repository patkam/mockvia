import { z } from "zod";
import {
  idSchema,
  nonEmptyString,
  regexSchema,
  schemaVersionSchema,
} from "./common.js";
import { fieldPathProblem } from "./field-path.js";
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

export const responseSchema = z.strictObject({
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
  delayMs: z
    .int()
    .min(0)
    .max(longestDelayMs)
    .optional()
    .describe("หน่วงเวลาก่อนตอบ เป็นมิลลิวินาที"),
  fault: z
    .enum(faults)
    .optional()
    .describe("timeout ไม่ตอบ, reset ตัดการเชื่อมต่อ, empty ตอบโดยไม่มี body"),
});

const existsSchema = z.strictObject({
  exists: z.boolean().describe("true คือต้องมี ค่าอะไรก็ได้, false คือต้องไม่มี"),
});

const valueSchema = z.union(
  [z.string(), z.number(), z.boolean(), z.null(), regexSchema, existsSchema],
  { error: 'ต้องเป็นค่าเดียว, { regex: "..." } หรือ { exists: true }' },
);

const fieldPathSchema = z.string().superRefine((path, context) => {
  const problem = fieldPathProblem(path);
  if (problem) context.addIssue({ code: "custom", message: problem });
});

const fieldsSchema = z.strictObject({
  fields: z
    .record(fieldPathSchema, valueSchema)
    .refine((fields) => Object.keys(fields).length > 0, "ต้องมีอย่างน้อยหนึ่ง field")
    .describe("field ของ JSON ที่ต้องตรงทุกตัว field อื่นไม่นำมาคิด"),
});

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
  query: z.record(nonEmptyString, valueSchema).optional(),
  headers: z.record(headerNameSchema, valueSchema).optional(),
  fields: z.record(fieldPathSchema, valueSchema).optional(),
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
  query: z
    .record(nonEmptyString, valueSchema)
    .optional()
    .describe("query param ที่ต้องตรงทุกตัว param อื่นไม่นำมาคิด"),
  exactQuery: z.boolean().optional().describe("ห้ามมี param อื่นนอกจากใน query"),
  headers: z
    .record(headerNameSchema, valueSchema)
    .optional()
    .describe("header ที่ต้องตรงทุกตัว ชื่อไม่สนตัวพิมพ์เล็กใหญ่"),
  body: z
    .union([fieldsSchema, regexSchema], {
      error: "ต้องมี fields หรือ regex",
    })
    .optional(),
  state: stateConditionSchema.optional().describe("เงื่อนไขของ store ที่ mock นี้ใช้"),
  response: idSchema.optional().describe("id ของ response ใน mock นี้"),
  off: offConditionsSchema.optional().describe("เงื่อนไขที่ปิดไว้ เก็บไว้แต่ไม่นำมาคิด"),
  notes: notesSchema.optional().describe("คำอธิบายของแต่ละเงื่อนไข"),
  check: sampleRequestSchema
    .optional()
    .describe("request ตัวอย่างของ matcher นี้ ใช้ตอนตรวจกับ API จริง"),
});

export const mockFileSchema = z.strictObject({
  schemaVersion: schemaVersionSchema.optional(),
  id: mockIdSchema.describe("ต้องตรงกับชื่อไฟล์"),
  method: z.enum(methods),
  url: urlSchema.describe("path, path ที่มี :param, path ที่ลงท้ายด้วย /* หรือ regex"),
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

export type MockFile = z.infer<typeof mockFileSchema>;
export type MockResponse = z.infer<typeof responseSchema>;
export type Matcher = z.infer<typeof matcherSchema>;
export type ConditionValue = z.infer<typeof valueSchema>;
export type StateAction = z.infer<typeof stateActionSchema>;
export type StateCondition = z.infer<typeof stateConditionSchema>;
export type Method = (typeof methods)[number];
export type Fault = (typeof faults)[number];

export const mockFileKeys = [
  mockFileSchema,
  responseSchema,
  labelSchema,
  matcherSchema,
  offConditionsSchema,
  notesSchema,
  mockCheckSchema,
  fieldsSchema,
  regexSchema,
  existsSchema,
  stateActionSchema,
  stateUpdateSchema,
  stateConditionSchema,
].flatMap((schema) => Object.keys(schema.shape));
