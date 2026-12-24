import { z } from "zod";
import { idSchema, nonEmptyString, schemaVersionSchema } from "./common.js";

export const defaultPort = 4000;
export const defaultControlPort = 4100;

const portSchema = z.int().min(1).max(65535);

const proxySchema = z.strictObject({
  target: z
    .url({
      protocol: /^https?$/,
      error: "ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://",
    })
    .describe("API จริง ใช้ตอนอัดและส่งต่อ request ที่ไม่มี mock"),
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
  proxy: proxySchema.optional(),
  presets: z
    .record(nonEmptyString, z.record(idSchema, idSchema))
    .optional()
    .describe("ชื่อ preset กับ response ที่บังคับของแต่ละ mock (mock id: response id)"),
});

export type ProjectFile = z.infer<typeof projectFileSchema>;

export const projectFileKeys = [projectFileSchema, proxySchema].flatMap(
  (schema) => Object.keys(schema.shape),
);
