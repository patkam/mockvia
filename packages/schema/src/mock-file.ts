import { z } from "zod";
import {
  idSchema,
  nonEmptyString,
  regexSchema,
  schemaVersionSchema,
} from "./common.js";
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
const headerText = /^[\t\x20-\x7e\x80-\xff]*$/;
const fieldPath = /^([^.[\]]+|\[(\d+|\*)\])(\.[^.[\]]+|\[(\d+|\*)\])*$/;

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

const headerValueSchema = z
  .string()
  .regex(headerText, "ค่าของ header ใช้ภาษาไทยหรือขึ้นบรรทัดใหม่ไม่ได้");

const headersSchema = z.record(
  z.string().regex(headerName, "ชื่อ header ใช้ไม่ได้ เช่น X-Request-Id"),
  z.union([headerValueSchema, z.array(headerValueSchema).min(1)], {
    error: 'ต้องเป็นข้อความหรือรายการข้อความ ตัวเลขให้ครอบด้วย "..."',
  }),
);

const labelSchema = z.strictObject({
  th: nonEmptyString.optional(),
  en: nonEmptyString.optional(),
});

export const responseSchema = z.strictObject({
  label: labelSchema.optional().describe("ชื่อที่แสดงในแอป"),
  status: z
    .int()
    .min(200)
    .max(599)
    .optional()
    .describe("HTTP status ไม่ใส่คือ 200"),
  headers: headersSchema.optional(),
  body: z.json().optional().describe("JSON หรือข้อความ"),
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

const valueSchema = z.union(
  [z.string(), z.number(), z.boolean(), z.null(), regexSchema],
  { error: 'ต้องเป็นค่าเดียว หรือ { regex: "..." }' },
);

const fieldsSchema = z.strictObject({
  fields: z
    .record(
      z
        .string()
        .regex(
          fieldPath,
          "path ของ field ผิด ตัวอย่างที่ใช้ได้ user.name, items[0].id",
        ),
      valueSchema,
    )
    .refine((fields) => Object.keys(fields).length > 0, "ต้องมีอย่างน้อยหนึ่ง field")
    .describe("field ของ JSON ที่ต้องตรงทุกตัว field อื่นไม่นำมาคิด"),
});

export const matcherSchema = z.strictObject({
  id: idSchema,
  query: z
    .record(nonEmptyString, valueSchema)
    .optional()
    .describe("query param ที่ต้องตรงทุกตัว param อื่นไม่นำมาคิด"),
  body: z
    .union([fieldsSchema, regexSchema], {
      error: "ต้องมี fields หรือ regex",
    })
    .optional(),
  response: idSchema.optional().describe("id ของ response ใน mock นี้"),
});

export const mockFileSchema = z.strictObject({
  schemaVersion: schemaVersionSchema.optional(),
  id: mockIdSchema.describe("ต้องตรงกับชื่อไฟล์"),
  method: z.enum(methods),
  url: urlSchema.describe("path, path ที่มี :param, path ที่ลงท้ายด้วย /* หรือ regex"),
  default: idSchema
    .optional()
    .describe("id ของ response เมื่อไม่มี matcher ไหนตรง"),
  responses: z.record(idSchema, responseSchema),
  matchers: z
    .array(matcherSchema)
    .optional()
    .describe("ตรวจจากบนลงล่าง ตัวแรกที่ตรงชนะ"),
});

export type MockFile = z.infer<typeof mockFileSchema>;
export type MockResponse = z.infer<typeof responseSchema>;
export type Matcher = z.infer<typeof matcherSchema>;
export type ConditionValue = z.infer<typeof valueSchema>;
export type Method = (typeof methods)[number];
export type Fault = (typeof faults)[number];

export const mockFileKeys = [
  mockFileSchema,
  responseSchema,
  labelSchema,
  matcherSchema,
  fieldsSchema,
  regexSchema,
].flatMap((schema) => Object.keys(schema.shape));
