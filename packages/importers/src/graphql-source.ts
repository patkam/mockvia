import { MockviaError } from "@mockvia/schema";
import {
  buildClientSchema,
  buildSchema,
  GraphQLError,
  type GraphQLSchema,
  type IntrospectionQuery,
} from "graphql";
import { isObject, objectOf } from "./values.js";

const definition =
  /^(extend\s+)?((type|interface|input|enum|union|scalar)\s+[A-Za-z_]|schema\b[^:\n]*\{)/m;

function introspectionIn(text: string): IntrospectionQuery | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    const content = objectOf(parsed);
    const found = isObject(content.data) ? content.data : content;
    return isObject(found.__schema)
      ? (found as unknown as IntrospectionQuery)
      : undefined;
  } catch {
    return undefined;
  }
}

function isDefinitions(location: string, text: string): boolean {
  const isNamed = /\.(graphqls?|gql|sdl)$/i.test(
    location.replace(/[?#].*$/s, ""),
  );
  return isNamed || (!/^\s*[{[]/.test(text) && definition.test(text));
}

export function graphqlSchemaIn(
  location: string,
  text: string,
): GraphQLSchema | undefined {
  const introspection = introspectionIn(text);
  if (!introspection && !isDefinitions(location, text)) return undefined;
  try {
    const schema = introspection
      ? buildClientSchema(introspection, { assumeValid: true })
      : buildSchema(text, { assumeValidSDL: true });
    if (!schema.getQueryType() && !schema.getMutationType()) {
      throw new Error("ไม่มี type Query หรือ Mutation");
    }
    return schema;
  } catch (error) {
    const { message } = error as Error;
    const [place] =
      error instanceof GraphQLError ? (error.locations ?? []) : [];
    throw new MockviaError([
      {
        file: location,
        ...(place && { line: place.line, column: place.column }),
        message: `อ่าน GraphQL schema นี้ไม่ได้: ${message}`,
      },
    ]);
  }
}
