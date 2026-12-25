import { z } from "zod";
import { idSchema, nonEmptyString, schemaVersionSchema } from "./common.js";
import { defaultStateKey, defaultStateLimit } from "./state-items.js";

export const defaultPort = 4000;
export const defaultControlPort = 4100;
export const defaultTimeoutMs = 120_000;
export const defaultMatchBodyBytes = 1024 * 1024;

const longestTimeoutMs = 2 ** 31 - 1;
const mostStateItems = 100_000;
const largestMatchBodyBytes = 100 * 1024 * 1024;

const portSchema = z.int().min(1).max(65535);

const proxySchema = z.strictObject({
  target: z
    .url({
      protocol: /^https?$/,
      error: "ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://",
    })
    .describe("API จริง ใช้ตอนอัดและส่งต่อ request ที่ไม่มี mock"),
});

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
