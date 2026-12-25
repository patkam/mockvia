import { z } from "zod";
import { idSchema, nonEmptyString, schemaVersionSchema } from "./common.js";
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

export const projectFileSchema = z.strictObject({
  schemaVersion: schemaVersionSchema.optional(),
  name: nonEmptyString.describe("ชื่อ project"),
  port: portSchema
    .optional()
    .describe(`port ของ mock server ไม่ใส่คือ ${defaultPort}`),
  controlPort: portSchema
    .optional()
    .describe(`port ของ control API ไม่ใส่คือ ${defaultControlPort}`),
  cors: z
    .boolean()
    .optional()
    .describe("ตอบ preflight และใส่ header CORS ให้เอง ไม่ใส่คือ true"),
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
  proxy: proxySchema.optional(),
  openapi: openApiSourceSchema
    .optional()
    .describe("ไฟล์หรือ URL ของ OpenAPI ล่าสุด ใช้ตรวจว่า mock ยังตรงอยู่ไหม"),
  presets: z
    .record(nonEmptyString, z.record(idSchema, idSchema))
    .optional()
    .describe("ชื่อ preset กับ response ที่บังคับของแต่ละ mock (mock id: response id)"),
});

export type ProjectFile = z.infer<typeof projectFileSchema>;

export const projectFileKeys = [
  projectFileSchema,
  proxySchema,
  storeSchema,
].flatMap((schema) => Object.keys(schema.shape));
