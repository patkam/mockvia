import type {
  CoverageReport,
  DriftAnswer,
  ErrorAnswer,
  Health,
  LogAnswer,
  MatchAnswer,
  OverridesAnswer,
  ReloadAnswer,
  RoutesAnswer,
  SessionsAnswer,
  StateAnswer,
} from "@mockvia/control-client";
import { conditionValueSchema, mockFileSchema } from "@mockvia/schema";
import { z } from "zod";

const count = z.int().min(0);

const graphql = z
  .strictObject({
    type: z.enum(["query", "mutation", "subscription"]).optional(),
    name: z.string().optional().describe("ชื่อ operation"),
    fields: z.array(z.string()).describe("field ชั้นบนสุดที่ขอ"),
  })
  .optional()
  .describe("operation ของ request ที่เป็น GraphQL");

const problem = z.strictObject({
  message: z.string(),
  file: z.string(),
  line: count.optional(),
  column: count.optional(),
});

const activePreset = z
  .strictObject({ name: z.string(), modified: z.boolean() })
  .nullable();

const overrides = z.record(z.string(), z.string());

export const health = z.strictObject({
  status: z.literal("ok"),
  version: z.string(),
  project: z.string(),
  folder: z.string(),
  url: z.string(),
  port: count,
  controlPort: count,
  readOnly: z.boolean().describe("true คือคำสั่งที่เปลี่ยนค่าใช้ไม่ได้"),
  problems: z
    .array(problem)
    .describe("จุดที่ทำให้ใช้ไฟล์ล่าสุดไม่ได้ ระหว่างนี้ยังใช้ mock ชุดก่อนหน้า"),
}) satisfies z.ZodType<Health>;

export const reload = z.strictObject({
  mocks: count,
  commit: z.string().nullable().describe("commit ที่ใช้อยู่ null คือไม่ได้โหลดจาก git"),
  warnings: z.array(problem),
}) satisfies z.ZodType<ReloadAnswer>;

export const route = mockFileSchema.extend({
  override: z.string().nullable(),
});

export const routes = z.strictObject({
  routes: z.array(route),
  presets: z.array(z.strictObject({ name: z.string(), overrides })),
  activePreset,
}) satisfies z.ZodType<RoutesAnswer>;

export const overridesNow = z.strictObject({
  overrides,
  activePreset,
}) satisfies z.ZodType<OverridesAnswer>;

const part = z.enum(["query", "headers", "body", "state"]);

const mismatch = z.strictObject({
  part,
  name: z.string().optional(),
  message: z.string(),
});

const checkedCondition = z.strictObject({
  matched: z.boolean(),
  part,
  name: z.string().optional(),
  is: conditionValueSchema
    .optional()
    .describe("ค่าที่ matcher ต้องการ ไม่ใส่เมื่อเป็น header ลับ"),
  message: z.string().optional(),
});

const checkedGroup = <Item extends z.ZodType>(item: Item) =>
  z.strictObject({
    matched: z.boolean(),
    match: z.enum(["all", "any"]),
    conditions: z.array(item),
  });

const checkedNode = z.union([
  checkedCondition,
  checkedGroup(z.union([checkedCondition, checkedGroup(checkedCondition)])),
]);

const tried = z.array(
  z.strictObject({
    id: z.string(),
    matched: z.boolean(),
    mismatches: z.array(mismatch),
    conditions: z
      .array(checkedNode)
      .describe("ผลของทุกเงื่อนไขและทุกกลุ่ม รวมที่ตรงแล้ว"),
  }),
);

const chosen = {
  mock: z.string().optional(),
  matcher: z.string().optional(),
  response: z.string().optional(),
  tried,
};

const outcomes = [
  "matcher",
  "default",
  "override",
  "no-matcher",
  "no-mock",
] as const;

export const match = z.strictObject({
  outcome: z.enum(outcomes),
  ...chosen,
  graphql,
  params: z.record(z.string(), z.string()),
  forwarded: z
    .boolean()
    .describe("true คือ request นี้จะถูกส่งต่อไป API จริงใน proxy.target"),
}) satisfies z.ZodType<MatchAnswer>;

const pairs = z.array(z.strictObject({ name: z.string(), value: z.string() }));

const loggedBody = z.strictObject({
  text: z.string(),
  size: count,
  truncated: z.boolean(),
});

export const log = z.strictObject({
  entries: z.array(
    z.strictObject({
      id: count,
      time: z.string(),
      method: z.string(),
      url: z.string(),
      session: z.string().optional(),
      path: z.string(),
      query: pairs,
      headers: pairs,
      body: loggedBody,
      outcome: z.enum([...outcomes, "proxy", "cors-preflight"]),
      ...chosen,
      graphql,
      status: z.int().nullable(),
      responseHeaders: pairs,
      responseBody: loggedBody,
      stateChange: z
        .strictObject({
          store: z.string(),
          action: z.enum(["add", "update", "remove", "clear"]),
          key: z.string().optional(),
        })
        .optional(),
      warnings: z.array(z.string()),
      durationMs: z.number().optional(),
      closedByClient: z.boolean().optional(),
    }),
  ),
  lastId: count.describe("id ล่าสุดที่เคยใช้ แม้ log ถูกล้างแล้ว"),
  logId: z.string().describe("เปลี่ยนเมื่อ log ถูกล้างหรือ server เริ่มใหม่"),
}) satisfies z.ZodType<LogAnswer>;

export const coverage = z.strictObject({
  startedAt: z.string(),
  mocks: z.array(
    z.strictObject({
      mock: z.string(),
      method: mockFileSchema.shape.method,
      url: mockFileSchema.shape.url,
      graphql: mockFileSchema.shape.graphql,
      wires: z.array(
        z.strictObject({
          matcher: z.string().nullable().describe("null คือ default"),
          response: z.string(),
          count,
        }),
      ),
      overrides: z
        .array(z.strictObject({ response: z.string(), count }))
        .describe("ครั้งที่ถูกบังคับด้วย override ไม่นับรวมใน wires"),
    }),
  ),
}) satisfies z.ZodType<CoverageReport>;

export const state = z.strictObject({
  name: z.string(),
  items: z.array(z.record(z.string(), z.json())),
}) satisfies z.ZodType<StateAnswer>;

export const sessions = z.strictObject({
  sessions: z.array(
    z.strictObject({
      name: z.string(),
      startedAt: z.string(),
      lastUsedAt: z.string(),
      overrides,
      activePreset,
      state: z
        .record(z.string(), count)
        .describe("จำนวนรายการในแต่ละ store ของ session นี้"),
    }),
  ),
}) satisfies z.ZodType<SessionsAnswer>;

export const drift = z.strictObject({
  drifts: z.array(
    z.strictObject({
      mock: z.string(),
      response: z.string(),
      against: z.enum(["openapi", "live"]),
      check: z.strictObject({
        result: z.enum(["same", "changed", "unchecked"]),
        changes: z.array(
          z.strictObject({
            kind: z.enum(["added", "removed", "type"]),
            path: z.string(),
            mock: z.string().optional(),
            real: z.string().optional(),
            isOptional: z.literal(true).optional(),
          }),
        ),
        reason: z.string().optional(),
        checkedAt: z.string(),
      }),
    }),
  ),
}) satisfies z.ZodType<DriftAnswer>;

export const failure = z.strictObject({
  error: z.strictObject({
    code: z.enum([
      "ROUTE_NOT_FOUND",
      "RESPONSE_NOT_FOUND",
      "PRESET_NOT_FOUND",
      "STATE_NOT_FOUND",
      "STATE_ITEM_INVALID",
      "ENDPOINT_NOT_FOUND",
      "INVALID_REQUEST",
      "PROJECT_PROBLEM",
      "NOT_ALLOWED",
      "UNAUTHORIZED",
      "READ_ONLY",
      "SOURCE_UNAVAILABLE",
      "INTERNAL",
    ]),
    message: z.string(),
    problems: z.array(problem).optional(),
  }),
}) satisfies z.ZodType<ErrorAnswer>;
