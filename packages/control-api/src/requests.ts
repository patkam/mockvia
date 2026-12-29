import { messageSchema } from "@mockvia/schema";
import { z } from "zod";

const text = z.string({ error: "ต้องเป็นข้อความ" });
const name = text.min(1, "ต้องไม่ว่าง");

export const overrideBody = z.strictObject({
  response: name.describe("id ของ response ใน mock นี้"),
});

export const presetBody = z.strictObject({
  name: name.describe("ชื่อ preset ใน mockvia.yaml"),
});

export const matchBody = z.strictObject({
  websocket: z
    .enum(["connect", "message"], { error: "ต้องเป็น connect หรือ message" })
    .optional()
    .describe(
      "ถาม mock ของ WebSocket ตอนเชื่อมต่อ หรือเมื่อได้รับข้อความซึ่งใส่ใน body ใช้ method GET",
    ),
  method: name,
  url: name.describe("path กับ query เช่น /users/search?name=xxx"),
  headers: z
    .record(z.string(), text, { error: "ต้องเป็น object ของข้อความ" })
    .optional(),
  body: text.optional().describe("body เป็นข้อความ เช่น JSON ที่แปลงเป็นข้อความแล้ว"),
});

const { body, close, fault } = messageSchema.shape;

export const sendBody = z
  .strictObject({
    connection: z
      .int({ error: "ต้องเป็นเลขของการเชื่อมต่อ" })
      .optional()
      .describe("ส่งให้การเชื่อมต่อนี้ ไม่ใส่คือทุกการเชื่อมต่อของ mock นี้"),
    response: name.optional().describe("ส่งทุกข้อความของ response นี้ใน mock"),
    body,
    close,
    fault,
  })
  .refine(
    ({ response, body, close, fault }) =>
      [response, body, close, fault].filter((value) => value !== undefined)
        .length === 1,
    "ต้องมีหนึ่งอย่างจาก response, body, close, fault",
  );

export const stateResetBody = z.strictObject({
  name: name.optional().describe("ไม่ใส่คือทุก store"),
});

export const stateBody = z.strictObject({
  items: z.array(z.record(z.string(), z.json()), {
    error: 'ต้องเป็นรายการ เช่น [{ "id": 1 }]',
  }),
});

export const driftBody = z.strictObject({
  against: z
    .enum(["openapi", "live"], { error: "ต้องเป็น openapi หรือ live" })
    .default("openapi")
    .describe("live ส่ง request ไป API จริงใน proxy.target"),
  route: name.optional().describe("ตรวจเฉพาะ mock นี้"),
});

const session = name
  .regex(/^[!-~]+$/, "ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และเครื่องหมาย ไม่มีเว้นวรรค")
  .optional();

export const sessionQuery = z.object({
  session: session.describe("ใช้ override, preset และ state ของ session นี้"),
});

export const observedQuery = z.object({
  session: session.describe("เฉพาะ request ของ session นี้ ไม่ใส่คือทุก request"),
});

export const logQuery = z.strictObject({
  ...observedQuery.shape,
  after: z.coerce
    .number({ error: "ต้องเป็นตัวเลข" })
    .int("ต้องเป็นจำนวนเต็ม")
    .optional()
    .describe("เฉพาะรายการที่ id มากกว่านี้ ใช้คู่กับ lastId"),
  before: z.coerce
    .number({ error: "ต้องเป็นตัวเลข" })
    .int("ต้องเป็นจำนวนเต็ม")
    .optional()
    .describe("เฉพาะรายการที่ id น้อยกว่านี้"),
  route: name.optional().describe("เฉพาะ request ที่ได้ mock นี้"),
});
