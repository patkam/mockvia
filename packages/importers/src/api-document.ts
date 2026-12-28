import {
  type Method,
  type MockFile,
  MockviaError,
  methods,
} from "@mockvia/schema";
import {
  type OpenedSource,
  openSource,
  type SourceKind,
} from "./open-source.js";
import { schemaShape } from "./schema-shape.js";
import type { Shape } from "./shape.js";
import { basePathOf, mockUrlOf } from "./url.js";
import { isObject, type JsonObject, objectOf, textOf } from "./values.js";

export interface ImportProblem {
  place: string;
  message: string;
}

export interface ApiBody {
  type: string;
  isJson: boolean;
  shape: Shape | undefined;
  example: { value: unknown } | undefined;
}

export interface ApiResponse {
  key: string;
  description: string;
  headers: { name: string; sample: unknown }[];
  body: ApiBody | undefined;
}

export interface ApiOperation {
  method: Method;
  path: string;
  url: MockFile["url"];
  urlWithBase: MockFile["url"];
  responses: ApiResponse[];
}

export interface ApiDocument {
  kind: Exclude<SourceKind, "postman" | "har" | "graphql">;
  title: string;
  basePath: string;
  operations: ApiOperation[];
  problems: ImportProblem[];
}

const jsonType = /[/+]json\b|^\*\/\*$/i;
const knownKeys = new Set([
  "summary",
  "description",
  "servers",
  "parameters",
  "$ref",
]);

const otherKinds = {
  har: "HAR",
  postman: "Postman Collection",
  graphql: "GraphQL schema",
} as const;

function exampleOf(media: JsonObject): ApiBody["example"] {
  if (media.example !== undefined) return { value: media.example };
  const [first] = Object.values(objectOf(media.examples));
  const { value } = objectOf(first);
  return value === undefined ? undefined : { value };
}

function preferred(types: readonly string[]): string | undefined {
  return types.find((type) => jsonType.test(type)) ?? types[0];
}

function bodyFrom(
  type: string,
  schema: unknown,
  example: ApiBody["example"],
): ApiBody {
  const isJson = jsonType.test(type);
  return {
    type: type === "*/*" ? "application/json" : type,
    isJson,
    shape: isObject(schema) ? schemaShape(schema) : undefined,
    example,
  };
}

function openApiBody({ content }: JsonObject): ApiBody | undefined {
  const contents = objectOf(content);
  const type = preferred(Object.keys(contents));
  if (type === undefined) return undefined;
  const media = objectOf(contents[type]);
  return bodyFrom(type, media.schema, exampleOf(media));
}

function swaggerBody(
  { schema, examples }: JsonObject,
  produces: readonly string[],
): ApiBody | undefined {
  const byType = objectOf(examples);
  const type = preferred(Object.keys(byType)) ?? preferred(produces);
  if (schema === undefined && Object.keys(byType).length === 0)
    return undefined;
  const value = type === undefined ? undefined : byType[type];
  return bodyFrom(
    type ?? "application/json",
    schema,
    value === undefined ? undefined : { value },
  );
}

function headersFrom(response: JsonObject): ApiResponse["headers"] {
  return Object.entries(objectOf(response.headers)).map(([name, value]) => {
    const header = objectOf(value);
    const example = exampleOf(header);
    const schema = header.schema ?? header;
    return {
      name,
      sample: example ? example.value : schemaShape(schema).sample(),
    };
  });
}

function baseOf({ kind, content }: OpenedSource): string {
  if (kind === "swagger") return basePathOf(textOf(content.basePath));
  const [server] = Array.isArray(content.servers) ? content.servers : [];
  const { url, variables } = objectOf(server);
  const filled = textOf(url).replace(/\{([^{}]+)\}/g, (_whole, name: string) =>
    String(objectOf(objectOf(variables)[name]).default ?? ""),
  );
  return basePathOf(filled);
}

const typesIn = (value: unknown) =>
  Array.isArray(value) ? value.map(String) : undefined;

function placeOf(path: readonly (string | number)[]): string {
  const [area, url, method, ...rest] = path;
  return area === "paths" && method !== undefined
    ? [`${String(method).toUpperCase()} ${url}`, ...rest].join(" › ")
    : path.join(" › ");
}

export function readDocument(source: OpenedSource): ApiDocument {
  const { kind, content, brokenRefs, location } = source;
  if (kind === "postman" || kind === "har" || kind === "graphql") {
    throw new MockviaError([
      {
        file: location,
        message: `ไฟล์นี้เป็น ${otherKinds[kind]} ให้ใช้ไฟล์ OpenAPI หรือ Swagger`,
      },
    ]);
  }
  const problems = brokenRefs.map(
    ({ path, message }): ImportProblem => ({
      place: placeOf(path),
      message: `อ่านส่วนที่อ้างด้วย $ref ไม่ได้: ${message}`,
    }),
  );
  const basePath = baseOf(source);
  const operations: ApiOperation[] = [];
  for (const [path, item] of Object.entries(objectOf(content.paths))) {
    if (path.startsWith("x-")) continue;
    for (const [name, value] of Object.entries(objectOf(item))) {
      if (knownKeys.has(name) || name.startsWith("x-")) continue;
      const method = methods.find((known) => known === name.toUpperCase());
      if (method === undefined || !isObject(value)) {
        problems.push({
          place: `${name.toUpperCase()} ${path}`,
          message: "Mockvia ไม่รองรับ method นี้",
        });
        continue;
      }
      const produces =
        typesIn(value.produces) ?? typesIn(content.produces) ?? [];
      operations.push({
        method,
        path,
        url: mockUrlOf(path),
        urlWithBase: mockUrlOf(`${basePath}${path}`),
        responses: Object.entries(objectOf(value.responses))
          .filter(([key]) => !key.startsWith("x-"))
          .map(([key, given]) => {
            const response = objectOf(given);
            return {
              key,
              description: textOf(response.description),
              headers: headersFrom(response),
              body:
                kind === "swagger"
                  ? swaggerBody(response, produces)
                  : openApiBody(response),
            };
          }),
      });
    }
  }
  if (Object.keys(objectOf(content.webhooks)).length > 0) {
    problems.push({
      place: "webhooks",
      message: "ไม่ได้นำเข้า webhooks เพราะเป็น request ที่ API ส่งออกไปเอง",
    });
  }
  return {
    kind,
    title: textOf(objectOf(content.info).title),
    basePath,
    operations,
    problems,
  };
}

export async function openApiDocument(location: string): Promise<ApiDocument> {
  return readDocument(await openSource(location));
}
