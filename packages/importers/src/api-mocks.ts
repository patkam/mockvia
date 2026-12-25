import { escapeTemplates, responseId } from "@mockvia/proxy";
import {
  headerText,
  type MockFile,
  type MockResponse,
  scalarText,
} from "@mockvia/schema";
import type {
  ApiBody,
  ApiDocument,
  ApiOperation,
  ApiResponse,
  ImportProblem,
} from "./api-document.js";
import { labelFrom } from "./labels.js";
import { isObject } from "./values.js";

type Json = NonNullable<MockResponse["body"]>;

export interface DraftMock {
  mock: Omit<MockFile, "id">;
  notes: string[];
}

const bodyless = new Set([204, 205, 304]);
const notCopied =
  /^(content-type|content-length|transfer-encoding|set-cookie)$/i;

export function statusOf(key: string, isOnly: boolean): number | undefined {
  if (key === "default") return isOnly ? 200 : 500;
  const status = Number(key.replace(/XX$/i, "00"));
  return Number.isInteger(status) && status >= 200 && status <= 599
    ? status
    : undefined;
}

export function withoutTemplates(value: unknown): unknown {
  if (typeof value === "string") return escapeTemplates(value);
  if (Array.isArray(value)) return value.map(withoutTemplates);
  return isObject(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          withoutTemplates(item),
        ]),
      )
    : value;
}

function parsedExample(value: unknown): unknown {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function sampleBody({
  type,
  isJson,
  example,
  shape,
}: ApiBody): Pick<MockResponse, "headers" | "body"> | undefined {
  const isPlainText = /^text\//i.test(type);
  if (!isJson) {
    const value = example?.value ?? (isPlainText ? shape?.sample() : undefined);
    if (typeof value !== "string") return undefined;
    return { headers: { "Content-Type": type }, body: escapeTemplates(value) };
  }
  const value = example ? parsedExample(example.value) : shape?.sample();
  if (value === undefined) return {};
  if (typeof value === "string") {
    return {
      headers: { "Content-Type": "application/json" },
      body: escapeTemplates(JSON.stringify(value)),
    };
  }
  const isDefaultType = /^application\/json$/i.test(type) || type === "";
  return {
    ...(!isDefaultType && { headers: { "Content-Type": type } }),
    body: withoutTemplates(value) as Json,
  };
}

function sampleHeaders({ headers }: ApiResponse): Record<string, string> {
  return Object.fromEntries(
    headers.flatMap(({ name, sample }) => {
      const text = scalarText(sample);
      const isUsable =
        text !== undefined && headerText.test(text) && !notCopied.test(name);
      return isUsable ? [[name, escapeTemplates(text)]] : [];
    }),
  );
}

function mockOfOperation(
  { method, url, urlWithBase, responses }: ApiOperation,
  usesBase: boolean,
): DraftMock {
  const notes: string[] = [];
  const made: Record<string, MockResponse> = {};
  for (const response of responses) {
    const { key, description, body } = response;
    const status = statusOf(key, responses.length === 1);
    if (status === undefined) {
      notes.push(`ไม่ได้นำเข้า response "${key}" เพราะ status นี้ใช้ไม่ได้`);
      continue;
    }
    const isSent = !bodyless.has(status);
    const sampled = isSent && body ? sampleBody(body) : {};
    if (!sampled) {
      notes.push(
        `response "${key}" เป็น ${body?.type} และไม่มี example จึงยังไม่มี body`,
      );
    }
    const headers = { ...sampleHeaders(response), ...sampled?.headers };
    made[responseId(status, Object.keys(made))] = {
      ...labelFrom(description),
      status,
      ...(Object.keys(headers).length > 0 && { headers }),
      ...(sampled?.body !== undefined && { body: sampled.body }),
    };
  }
  if (Object.keys(made).length === 0) {
    notes.push("เอกสารไม่ได้ระบุ response จึงสร้าง response 200 เปล่าให้");
    made.ok = { status: 200 };
  }
  const isOk = ([, { status = 200 }]: [string, MockResponse]) => status < 300;
  const all = Object.entries(made);
  const [fallback] = all.find(isOk) ?? (all[0] as [string, MockResponse]);
  return {
    mock: {
      method,
      url: usesBase ? urlWithBase : url,
      default: fallback,
      responses: made,
    },
    notes,
  };
}

export function mocksOfDocument(
  { operations, problems }: ApiDocument,
  usesBase: boolean,
): { drafts: DraftMock[]; problems: ImportProblem[] } {
  return {
    drafts: operations.map((item) => mockOfOperation(item, usesBase)),
    problems,
  };
}
