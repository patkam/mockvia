import { checkProject } from "@mockvia/drift";
import { idSchema, nonEmptyString } from "@mockvia/schema";
import { z } from "zod";
import { mockIn } from "./problems.js";
import type { Project } from "./project.js";
import { describeDrifts } from "./read-tools.js";
import type { RunningServer } from "./running.js";
import { defineTool, session, type Tool, toJson } from "./tool.js";

const untilReset =
  "มีผลกับทุก request ที่ไม่อยู่ใน session อื่น จนกว่าจะเรียก reset_overrides";

export function runTools(project: Project, server: RunningServer): Tool[] {
  return [
    defineTool({
      name: "set_override",
      description: `บังคับให้ mock ตอบ response ที่เลือกโดยไม่ดู matcher ไม่แก้ไฟล์ ${untilReset}`,
      input: z.strictObject({
        mock: idSchema,
        response: idSchema.nullable().describe("null คือเลิกบังคับ mock นี้"),
        session,
      }),
      run: async ({ mock, response, session: name }) => {
        const client = await server.client(name);
        return toJson(
          response === null
            ? await client.clearOverride(mock)
            : await client.setOverride(mock, response),
        );
      },
    }),
    defineTool({
      name: "apply_preset",
      description: `บังคับ response ของหลาย mock พร้อมกันด้วย preset ไม่แก้ไฟล์ ${untilReset}`,
      input: z.strictObject({ name: nonEmptyString, session }),
      run: async ({ name, session: sessionName }) =>
        toJson(await (await server.client(sessionName)).applyPreset(name)),
    }),
    defineTool({
      name: "reset_overrides",
      description: "ยกเลิก override และ preset ให้ทุก mock กลับไปใช้ matcher",
      input: z.strictObject({ session }),
      run: async ({ session: name }) => {
        await (await server.client(name)).reset();
        return "ทุก mock กลับไปใช้ matcher แล้ว";
      },
    }),
    defineTool({
      name: "reset_state",
      description: "คืนข้อมูลที่ mock server จำไว้เป็นค่าตั้งต้น",
      input: z.strictObject({
        store: nonEmptyString.optional().describe("ไม่ใส่คือทุก store"),
        session,
      }),
      run: async ({ store, session: name }) => {
        await (await server.client(name)).resetState(store);
        return `${store === undefined ? "ทุก store" : `store ${store}`} กลับไปเป็นค่าตั้งต้นแล้ว`;
      },
    }),
    defineTool({
      name: "check_drift",
      description:
        "ตรวจตอนนี้ว่า response ของ mock ยังตรงกับไฟล์ OpenAPI และ GraphQL schema ของ project (openapi) หรือ API จริง (live) ไหม live ส่ง request ไป API จริงที่ตั้งไว้ใน proxy.target",
      input: z.strictObject({
        against: z.enum(["openapi", "live"]),
        mock: idSchema.optional().describe("ไม่ใส่คือทุก mock"),
      }),
      run: async ({ against, mock }) => {
        const loaded = await project.read();
        if (mock !== undefined) mockIn(loaded.mocks, mock);
        return describeDrifts(await checkProject(loaded, { against, mock }));
      },
    }),
  ];
}
