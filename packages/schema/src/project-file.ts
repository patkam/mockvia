import { z } from "zod";
import { idSchema, nonEmptyString, schemaVersionSchema } from "./common.js";
import { defaultFakeLocale, fakeLocales } from "./fake.js";
import { headerNameSchema, headerText } from "./mock-file.js";
import { isSecretName, variablesIn } from "./secrets.js";
import { defaultStateKey, defaultStateLimit } from "./state-items.js";
import { urlPathProblem } from "./url-path.js";

export const defaultPort = 4000;
export const defaultControlPort = 4100;
export const defaultTimeoutMs = 120_000;
export const defaultMatchBodyBytes = 1024 * 1024;

const longestTimeoutMs = 2 ** 31 - 1;
const mostStateItems = 100_000;
const largestMatchBodyBytes = 100 * 1024 * 1024;

const portSchema = z.int().min(1).max(65535);

export const hostSchema = z
  .string()
  .regex(
    /^[a-z0-9:._-]+$/i,
    "ต้องเป็น IP หรือชื่อเครื่อง ไม่มี http:// และ port เช่น 0.0.0.0",
  );

function isOrigin(text: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+$/.test(text)) return false;
  if (!/^https?:/.test(text)) return true;
  return URL.canParse(text) && new URL(text).origin === text;
}

export const corsSchema = z.union(
  [
    z.boolean(),
    z
      .array(
        z
          .string()
          .refine(
            isOrigin,
            "ต้องเป็น origin ตัวพิมพ์เล็ก ไม่มี path เช่น https://app.example.com",
          ),
      )
      .min(1),
  ],
  {
    error: "ต้องเป็น true, false หรือรายการ origin เช่น [https://app.example.com]",
  },
);

const recordPathSchema = z.string().superRefine((path, context) => {
  const problem = urlPathProblem(path);
  if (problem) context.addIssue({ code: "custom", message: problem });
});

const proxyHeadersSchema = z
  .record(
    headerNameSchema,
    z.string().regex(headerText, "ค่าของ header ใช้ภาษาไทยหรือขึ้นบรรทัดใหม่ไม่ได้"),
  )
  .superRefine((headers, context) => {
    for (const [name, value] of Object.entries(headers)) {
      if (!isSecretName(name) && name.toLowerCase() !== "cookie") continue;
      if (variablesIn(value).length > 0) continue;
      context.addIssue({
        code: "custom",
        path: [name],
        message: `ห้ามเขียนค่าลับในไฟล์นี้ ให้ใส่ค่าในไฟล์ .env แล้วอ้างด้วย \${ชื่อ} เช่น Bearer \${API_TOKEN}`,
      });
    }
  });

export const proxySchema = z.strictObject({
  target: z
    .url({
      protocol: /^https?$/,
      error: "ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://",
    })
    .refine((target) => {
      if (!URL.canParse(target)) return true;
      const { username, password, search, hash } = new URL(target);
      return `${username}${password}${search}${hash}` === "";
    }, "ใส่ได้แค่ที่อยู่กับ path เช่น https://api.example.com/v1 ส่วนค่าลับให้ใส่ใน headers")
    .describe("API จริงที่รับ request ที่ไม่มี mock"),
  headers: proxyHeadersSchema
    .optional()
    .describe(
      `header ที่ใส่เพิ่มตอนส่งไป API จริง ค่าลับอ้างด้วย \${ชื่อ} จากไฟล์ .env หรือ environment variable ที่ขึ้นต้นด้วย MOCKVIA_`,
    ),
  record: z
    .array(recordPathSchema)
    .optional()
    .describe("อัดเฉพาะ path เหล่านี้ เช่น /api/* ไม่ใส่คืออัดทุก path"),
});

export const openApiSourceSchema = nonEmptyString.refine((source) => {
  if (!/^https?:/i.test(source)) return true;
  if (!URL.canParse(source)) return false;
  const { username, password } = new URL(source);
  return `${username}${password}` === "";
}, "ต้องเป็นไฟล์ หรือ URL ที่ไม่มีชื่อผู้ใช้และรหัสผ่าน");

const storeSchema = z.strictObject({
  key: nonEmptyString
    .optional()
    .describe(`field ที่เป็น key ของรายการ ไม่ใส่คือ ${defaultStateKey}`),
  limit: z
    .int()
    .min(1)
    .max(mostStateItems)
    .optional()
    .describe(`จำนวนรายการสูงสุด ไม่ใส่คือ ${defaultStateLimit}`),
});

export const newIds = ["number", "uuid"] as const;

export const resourceSettingsSchema = z.strictObject({
  prefix: z
    .string()
    .regex(/^(\/[^\s/?#:*]+)+$/, "ต้องเป็น path เช่น /api ไม่มี / ปิดท้าย")
    .optional()
    .describe("path ที่ใส่นำหน้าทุก route เช่น /api"),
  newId: z
    .enum(newIds)
    .optional()
    .describe("id ของรายการใหม่ที่ไม่ได้ส่ง id มา ไม่ใส่คือ number"),
  persist: z
    .boolean()
    .optional()
    .describe("เขียนข้อมูลที่เปลี่ยนกลับลงไฟล์ ไม่ใส่คือ false"),
});

export const fakeSettingsSchema = z.strictObject({
  locale: z
    .enum(fakeLocales)
    .optional()
    .describe(`ภาษาของ {{fake.*}} ไม่ใส่คือ ${defaultFakeLocale}`),
  seed: z
    .int()
    .optional()
    .describe("ให้ request เดิมได้ค่าเดิมทุกครั้ง ไม่ใส่คือสุ่มใหม่ทุก request"),
});

export const projectFileSchema = z.strictObject({
  schemaVersion: schemaVersionSchema.optional(),
  name: nonEmptyString.describe("ชื่อ project"),
  host: hostSchema
    .optional()
    .describe(
      "ที่อยู่ที่ mockvia serve เปิดรับ ไม่ใส่คือ 127.0.0.1 ค่าอื่นต้องตั้ง token ด้วย ส่วนแอปเปิดเฉพาะในเครื่องเสมอ",
    ),
  port: portSchema
    .optional()
    .describe(`port ของ mock server ไม่ใส่คือ ${defaultPort}`),
  controlPort: portSchema
    .optional()
    .describe(`port ของ control API ไม่ใส่คือ ${defaultControlPort}`),
  cors: corsSchema
    .optional()
    .describe(
      "ตอบ preflight และใส่ header CORS ให้เอง ใส่รายการ origin เพื่อให้เฉพาะเว็บเหล่านั้น ไม่ใส่คือ true",
    ),
  matchHeader: z
    .boolean()
    .optional()
    .describe("ใส่ header X-Mockvia-Match ใน response ไม่ใส่คือ true"),
  timeoutMs: z
    .int()
    .min(1)
    .max(longestTimeoutMs)
    .optional()
    .describe(`fault timeout ค้างได้นานสุดกี่มิลลิวินาที ไม่ใส่คือ ${defaultTimeoutMs}`),
  matchBodyBytes: z
    .int()
    .min(1)
    .max(largestMatchBodyBytes)
    .optional()
    .describe(
      `ขนาด body ที่ใหญ่สุดที่นำมาเทียบ เป็น byte ไม่ใส่คือ ${defaultMatchBodyBytes}`,
    ),
  state: z
    .record(idSchema, storeSchema)
    .optional()
    .describe("store ที่ mock จำข้อมูลได้ ค่าตั้งต้นอยู่ใน state/<ชื่อ>.json"),
  resources: z
    .record(idSchema, resourceSettingsSchema)
    .optional()
    .describe(
      "ค่าของ API ที่สร้างจากไฟล์ resources/<ชื่อ>.json รูปแบบเดียวกับ db.json ของ json-server",
    ),
  fake: fakeSettingsSchema.optional().describe("ค่าของข้อมูลปลอม {{fake.*}}"),
  proxy: proxySchema.optional(),
  openapi: openApiSourceSchema
    .optional()
    .describe("ไฟล์หรือ URL ของ OpenAPI ล่าสุด ใช้ตรวจว่า mock ยังตรงอยู่ไหม"),
  graphql: openApiSourceSchema
    .optional()
    .describe(
      "ไฟล์หรือ URL ของ GraphQL schema ล่าสุด (SDL หรือผล introspection) ใช้ตรวจ mock ของ GraphQL",
    ),
  presets: z
    .record(nonEmptyString, z.record(idSchema, idSchema))
    .optional()
    .describe("ชื่อ preset กับ response ที่บังคับของแต่ละ mock (mock id: response id)"),
});

export type FakeSettings = z.infer<typeof fakeSettingsSchema>;
export type ProjectFile = z.infer<typeof projectFileSchema>;

export const projectFileKeys = [
  projectFileSchema,
  proxySchema,
  storeSchema,
  resourceSettingsSchema,
  fakeSettingsSchema,
].flatMap((schema) => Object.keys(schema.shape));
