import { z } from "zod";
import { regexProblem } from "./regex.js";

export const schemaVersion = 1;
export const groupsVersion = 2;

export const schemaVersionSchema = z
  .literal(schemaVersion)
  .describe("เวอร์ชันของรูปแบบไฟล์ ไม่ใส่คือ 1");

export const mockVersionSchema = z
  .literal([schemaVersion, groupsVersion])
  .describe(
    "เวอร์ชันของรูปแบบไฟล์ ไม่ใส่คือ 1 ไฟล์ที่ใช้ graphql, websocket, groups, not, resource, fake หรือ $repeat คือ 2 Mockvia ใส่ให้ตอนบันทึก",
  );

export const nonEmptyString = z.string().min(1);

export const idSchema = z
  .string()
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "ใช้ได้เฉพาะ a-z, 0-9 และ - คั่นระหว่างคำ เช่น not-found",
  );

export const regexSchema = z.strictObject({
  regex: nonEmptyString
    .superRefine((pattern, context) => {
      const problem = regexProblem(pattern);
      if (problem) context.addIssue({ code: "custom", message: problem });
    })
    .describe("regex แบบ RE2 ต้องตรงทั้งค่า ถ้าต้องการตรงบางส่วนให้ใส่ .* เอง"),
  ignoreCase: z.boolean().optional().describe("ไม่สนตัวพิมพ์เล็กใหญ่"),
});

export type RegexCondition = z.infer<typeof regexSchema>;
