import { z } from "zod";
import * as answers from "./answers.js";
import * as requests from "./requests.js";

type Json = Record<string, unknown>;

const components = {
  Health: answers.health,
  Reload: answers.reload,
  Routes: answers.routes,
  Overrides: answers.overridesNow,
  Log: answers.log,
  Match: answers.match,
  Connections: answers.connections,
  Sent: answers.sent,
  Coverage: answers.coverage,
  State: answers.state,
  Sessions: answers.sessions,
  Drift: answers.drift,
  Failure: answers.failure,
} as const;

interface Endpoint {
  id: string;
  summary: string;
  answer: keyof typeof components | "none" | "document";
  body?: z.ZodType;
  isBodyOptional?: true;
  params?: string[];
  query?: z.ZodObject;
  failures?: number[];
}

const endpoints: Record<string, Record<string, Endpoint>> = {
  "/health": {
    get: {
      id: "health",
      summary: "สถานะ ชื่อ project และ port",
      answer: "Health",
    },
  },
  "/reload": {
    post: {
      id: "reload",
      summary: "อ่าน project ใหม่ และดึงจาก git ก่อนถ้าเปิดจาก git",
      answer: "Reload",
      failures: [422, 502],
    },
  },
  "/routes": {
    get: {
      id: "routes",
      query: requests.sessionQuery,
      summary: "ทุก mock พร้อม response, matcher, default, override และ preset",
      answer: "Routes",
    },
  },
  "/routes/{routeId}/override": {
    put: {
      id: "setOverride",
      query: requests.sessionQuery,
      summary: "บังคับให้ mock ตอบ response นี้ทุก request",
      answer: "Overrides",
      params: ["routeId"],
      body: requests.overrideBody,
      failures: [404],
    },
    delete: {
      id: "clearOverride",
      query: requests.sessionQuery,
      summary: "ยกเลิก override ของ mock นี้",
      answer: "Overrides",
      params: ["routeId"],
      failures: [404],
    },
  },
  "/preset": {
    put: {
      id: "applyPreset",
      query: requests.sessionQuery,
      summary: "ใช้ preset ส่วน mock ที่ไม่อยู่ใน preset กลับไปใช้ matcher",
      answer: "Overrides",
      body: requests.presetBody,
      failures: [404],
    },
  },
  "/reset": {
    post: {
      id: "reset",
      query: requests.sessionQuery,
      summary: "ยกเลิก override ทุก mock",
      answer: "Overrides",
    },
  },
  "/log": {
    get: {
      id: "log",
      summary: "request ล่าสุด เก่ามาก่อน",
      answer: "Log",
      query: requests.logQuery,
    },
    delete: {
      id: "clearLog",
      query: requests.observedQuery,
      summary: "ล้าง request log",
      answer: "none",
    },
  },
  "/match": {
    post: {
      id: "match",
      query: requests.sessionQuery,
      summary: "บอกว่า request ตัวอย่างจะได้ response ไหน โดยไม่ส่งจริง",
      answer: "Match",
      body: requests.matchBody,
    },
  },
  "/ws": {
    get: {
      id: "connections",
      query: requests.observedQuery,
      summary: "การเชื่อมต่อ WebSocket ที่เปิดอยู่ เก่ามาก่อน",
      answer: "Connections",
    },
  },
  "/ws/{routeId}/send": {
    post: {
      id: "sendToSocket",
      query: requests.observedQuery,
      summary: "ส่งข้อความให้การเชื่อมต่อที่เปิดอยู่ของ mock นี้ หรือปิดการเชื่อมต่อ",
      answer: "Sent",
      params: ["routeId"],
      body: requests.sendBody,
      failures: [404],
    },
  },
  "/coverage": {
    get: {
      id: "coverage",
      query: requests.observedQuery,
      summary: "ทุกเส้นของทุก mock พร้อมจำนวนครั้งที่ถูกใช้",
      answer: "Coverage",
    },
  },
  "/coverage/start": {
    post: {
      id: "startCoverage",
      query: requests.observedQuery,
      summary: "เริ่มนับใหม่",
      answer: "Coverage",
    },
  },
  "/state/reset": {
    post: {
      id: "resetState",
      query: requests.sessionQuery,
      summary: "คืนค่าตั้งต้นของทุก store หรือ store เดียว",
      answer: "none",
      body: requests.stateResetBody,
      isBodyOptional: true,
      failures: [404],
    },
  },
  "/state/{name}": {
    get: {
      id: "readState",
      query: requests.sessionQuery,
      summary: "รายการใน store ตอนนี้",
      answer: "State",
      params: ["name"],
      failures: [404],
    },
    put: {
      id: "writeState",
      query: requests.sessionQuery,
      summary: "แทนรายการทั้งหมดใน store ไฟล์ค่าตั้งต้นไม่เปลี่ยน",
      answer: "State",
      params: ["name"],
      body: requests.stateBody,
      failures: [404],
    },
  },
  "/sessions": {
    get: {
      id: "sessions",
      summary: "session ที่ยังอยู่ ตัวที่ใช้ล่าสุดมาก่อน",
      answer: "Sessions",
    },
  },
  "/sessions/{name}": {
    delete: {
      id: "endSession",
      summary: "ลบ override, preset, state และ coverage ของ session นี้",
      answer: "none",
      params: ["name"],
    },
  },
  "/drift": {
    get: {
      id: "drift",
      summary: "ผลตรวจ mock เก่าครั้งล่าสุด",
      answer: "Drift",
    },
    post: {
      id: "checkDrift",
      summary: "ตรวจตอนนี้ว่า mock ยังตรงกับ OpenAPI หรือ API จริงไหม",
      answer: "Drift",
      body: requests.driftBody,
      isBodyOptional: true,
      failures: [404, 422],
    },
  },
  "/openapi.json": {
    get: {
      id: "openapi",
      summary: "เอกสาร OpenAPI นี้",
      answer: "document",
    },
  },
};

const failureTexts: Readonly<Record<number, string>> = {
  400: "ข้อมูลที่ส่งมาไม่ถูกต้อง",
  401: "ไม่มี token หรือ token ผิด",
  403: "เรียกจากหน้าเว็บ จากเครื่องอื่นโดย server ไม่ได้ตั้ง token หรือ server เป็นแบบอ่านอย่างเดียว",
  404: "ไม่มี mock, response, preset, store หรือการเชื่อมต่อนี้",
  422: "project ยังตั้งค่าไม่พร้อม เช่น ไม่มีไฟล์ OpenAPI",
  502: "ดึง project จาก git ไม่ได้",
};

function schemaOf(schema: z.ZodType, io: "input" | "output"): Json {
  const { $schema: _dialect, ...body } = z.toJSONSchema(schema, { io });
  return body;
}

function componentOf(
  name: string,
  schema: z.ZodType,
  io: "input" | "output",
): [string, Json] {
  const text = JSON.stringify(schemaOf(schema, io));
  const own = `"#/components/schemas/${name}/$defs/`;
  return [name, JSON.parse(text.replaceAll('"#/$defs/', own))];
}

const bodyName = (id: string) => `${id}Body`;

const refTo = (name: string) => ({
  "application/json": { schema: { $ref: `#/components/schemas/${name}` } },
});

function answerOf({ answer }: Endpoint): Json {
  if (answer === "none") return { 204: { description: "สำเร็จ" } };
  const content =
    answer === "document"
      ? { "application/json": { schema: { type: "object" } } }
      : refTo(answer);
  return { 200: { description: "สำเร็จ", content } };
}

function parametersOf({ params = [], query }: Endpoint): Json[] {
  const fields = Object.entries(query?.shape ?? {}) as [string, z.ZodType][];
  return [
    ...params.map((name) => ({
      name,
      in: "path",
      required: true,
      schema: { type: "string" },
    })),
    ...fields.map(([name, field]) => {
      const { description, ...schema } = schemaOf(field, "output");
      return { name, in: "query", description, schema };
    }),
  ];
}

function operationOf(endpoint: Endpoint): Json {
  const { id, summary, body, isBodyOptional, query, failures = [] } = endpoint;
  const codes = [...(body || query ? [400] : []), 401, 403, ...failures];
  const parameters = parametersOf(endpoint);
  return {
    operationId: id,
    summary,
    ...(parameters.length > 0 && { parameters }),
    ...(body && {
      requestBody: {
        required: !isBodyOptional,
        content: refTo(bodyName(id)),
      },
    }),
    responses: {
      ...answerOf(endpoint),
      ...Object.fromEntries(
        codes.map((code) => [
          code,
          { description: failureTexts[code], content: refTo("Failure") },
        ]),
      ),
    },
  };
}

export function openApiOf(version: string): Json {
  const bodies = Object.values(endpoints)
    .flatMap((methods) => Object.values(methods))
    .flatMap(({ id, body }) =>
      body ? [componentOf(bodyName(id), body, "input")] : [],
    );
  return {
    openapi: "3.1.0",
    info: {
      title: "Mockvia control API",
      version,
      description:
        "ดูและสั่ง mock server ที่กำลังทำงาน เรียกจากเครื่องอื่นได้เมื่อ server ตั้ง token ไว้",
    },
    servers: [{ url: "/__mockvia" }],
    security: [{}, { token: [] }],
    paths: Object.fromEntries(
      Object.entries(endpoints).map(([path, methods]) => [
        path,
        Object.fromEntries(
          Object.entries(methods).map(([method, endpoint]) => [
            method,
            operationOf(endpoint),
          ]),
        ),
      ]),
    ),
    components: {
      securitySchemes: { token: { type: "http", scheme: "bearer" } },
      schemas: Object.fromEntries([
        ...Object.entries(components).map(([name, schema]) =>
          componentOf(name, schema, "output"),
        ),
        ...bodies,
      ]),
    },
  };
}
