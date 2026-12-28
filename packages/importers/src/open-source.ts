import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import SwaggerParser from "@apidevtools/swagger-parser";
import { isDbFile, MockviaError, YamlSource } from "@mockvia/schema";
import type { GraphQLSchema } from "graphql";
import { graphqlSchemaIn } from "./graphql-source.js";
import { isObject, type JsonObject, objectOf, textOf } from "./values.js";

export type SourceKind = "openapi" | "swagger" | "postman" | "har" | "graphql";

export interface BrokenRef {
  path: readonly (string | number)[];
  message: string;
}

export interface OpenedSource {
  location: string;
  kind: SourceKind;
  content: JsonObject;
  brokenRefs: BrokenRef[];
  schema?: GraphQLSchema;
}

interface RefError {
  message: string;
  path?: (string | number)[];
}

const isUrl = (location: string) => /^https?:\/\//i.test(location);
const longestFetchMs = 30_000;
const largestSource = 50 * 1024 * 1024;

export function locationOf(folder: string, source: string): string {
  return isUrl(source) ? source : resolve(folder, source);
}

export function nameOfSource(location: string): string {
  return isUrl(location) ? location : basename(location);
}

function failure(file: string, message: string): MockviaError {
  return new MockviaError([{ file, message }]);
}

async function fetchText(url: string): Promise<string> {
  const reply = await fetch(url, {
    headers: { Accept: "application/json, application/yaml, */*" },
    signal: AbortSignal.timeout(longestFetchMs),
  });
  if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
  const text = await reply.text();
  if (text.length > largestSource) throw new Error("50 MB");
  return text;
}

function reasonOf(error: unknown): string {
  const { cause, message } = error as Error;
  const { code } = objectOf(cause ?? error) as { code?: unknown };
  return textOf(code) || message;
}

export async function readText(location: string): Promise<string> {
  try {
    return isUrl(location)
      ? await fetchText(location)
      : await readFile(location, "utf8");
  } catch (error) {
    throw failure(
      location,
      `เปิดไฟล์นี้ไม่ได้ (${reasonOf(error)}) ให้ตรวจที่อยู่ของไฟล์หรือ URL`,
    );
  }
}

function parseText(location: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return new YamlSource(location, text).value;
  }
}

function kindOfContent(content: JsonObject): SourceKind | undefined {
  if (/^3\./.test(String(content.openapi))) return "openapi";
  if (Number(content.swagger) === 2) return "swagger";
  if (Array.isArray(objectOf(content.log).entries)) return "har";
  const { schema } = objectOf(content.info);
  return /collection\/v2\.\d/.test(textOf(schema)) ? "postman" : undefined;
}

async function followRefs(
  location: string,
  content: JsonObject,
): Promise<Pick<OpenedSource, "content" | "brokenRefs">> {
  const remote = isUrl(location) ? new URL(location).origin : undefined;
  const options = {
    continueOnError: true,
    dereference: { circular: true },
    resolve: {
      ...(remote !== undefined && { file: false }),
      http: {
        order: 1,
        safeUrlResolver: false,
        canRead: ({ url }: { url: string }) =>
          URL.canParse(url) && new URL(url).origin === remote,
        read: ({ url }: { url: string }) => fetchText(url),
      },
    },
  };
  try {
    await new SwaggerParser().dereference(
      location,
      content as never,
      options as never,
    );
    return { content, brokenRefs: [] };
  } catch (error) {
    const { errors } = error as { errors?: RefError[] };
    if (!errors) {
      throw failure(location, `อ่านไฟล์นี้ไม่ได้: ${(error as Error).message}`);
    }
    return {
      content,
      brokenRefs: errors.map(({ path = [], message }) => ({ path, message })),
    };
  }
}

const contentOf = (parsed: unknown): JsonObject => {
  const wrapped = isObject(parsed) ? parsed : {};
  return isObject(wrapped.collection) ? wrapped.collection : wrapped;
};

export async function readDbText(
  location: string,
): Promise<string | undefined> {
  const text = await readText(location);
  try {
    const parsed: unknown = JSON.parse(text);
    const isOther = kindOfContent(contentOf(parsed)) !== undefined;
    return !isOther && !("__schema" in objectOf(parsed)) && isDbFile(parsed)
      ? text
      : undefined;
  } catch {
    return undefined;
  }
}

export async function openSource(location: string): Promise<OpenedSource> {
  const text = await readText(location);
  const schema = graphqlSchemaIn(location, text);
  if (schema) {
    return { location, kind: "graphql", content: {}, brokenRefs: [], schema };
  }
  const content = contentOf(parseText(location, text));
  const kind = kindOfContent(content);
  if (kind === undefined) {
    throw failure(
      location,
      "ไฟล์นี้ไม่ใช่ OpenAPI 3, Swagger 2.0, Postman Collection v2.1, HAR หรือ GraphQL schema ถ้ามาจาก Postman ให้ export ใหม่เป็น Collection v2.1 ถ้าเป็น db.json ของ json-server ให้เพิ่มในหน้า Resource",
    );
  }
  return kind === "postman" || kind === "har"
    ? { location, kind, content, brokenRefs: [] }
    : { location, kind, ...(await followRefs(location, content)) };
}

export async function openGraphql(location: string): Promise<GraphQLSchema> {
  const schema = graphqlSchemaIn(location, await readText(location));
  if (schema) return schema;
  throw failure(
    location,
    "ไฟล์นี้ไม่ใช่ GraphQL schema ให้ใช้ไฟล์ SDL หรือผล introspection",
  );
}
