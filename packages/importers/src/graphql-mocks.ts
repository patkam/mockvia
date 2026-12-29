import {
  defaultGraphqlUrl,
  graphqlTypes,
  type MockResponse,
} from "@mockvia/schema";
import {
  type GraphQLField,
  type GraphQLInputType,
  type GraphQLOutputType,
  type GraphQLSchema,
  isAbstractType,
  isCompositeType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isRequiredArgument,
  isRequiredInputField,
  type OperationTypeNode,
} from "graphql";
import type { ImportProblem } from "./api-document.js";
import type { DraftMock } from "./api-mocks.js";
import { leafSample, outputShape } from "./graphql-shape.js";
import { labelFrom } from "./labels.js";
import { isObject } from "./values.js";

type Field = GraphQLField<unknown, unknown>;
type Json = NonNullable<MockResponse["body"]>;

export interface GraphqlChoices {
  url?: string | undefined;
}

export interface GraphqlSummary {
  url: string;
}

function sampleInput(type: GraphQLInputType): unknown {
  if (isNonNullType(type)) return sampleInput(type.ofType);
  if (isListType(type)) return [sampleInput(type.ofType)];
  if (!isInputObjectType(type)) return leafSample(type);
  const all = Object.values(type.getFields());
  const wanted = type.isOneOf
    ? all.slice(0, 1)
    : all.filter(isRequiredInputField);
  return Object.fromEntries(
    wanted.map((field) => [field.name, sampleInput(field.type)]),
  );
}

function selectionOf(
  type: GraphQLOutputType,
  value: unknown,
  schema: GraphQLSchema,
  indent: string,
): string | undefined {
  if (isNonNullType(type)) {
    return selectionOf(type.ofType, value, schema, indent);
  }
  if (isListType(type)) {
    const [item] = value as unknown[];
    return item === undefined && isComposite(type.ofType)
      ? undefined
      : selectionOf(type.ofType, item, schema, indent);
  }
  if (!isCompositeType(type)) return "";
  if (!isObject(value)) return undefined;
  if (isAbstractType(type)) {
    const name = String(value.__typename);
    const own = schema.getType(name) as GraphQLOutputType;
    const inner = selectionOf(own, value, schema, `${indent}  `);
    return ` {\n${indent}  __typename\n${indent}  ... on ${name}${inner}\n${indent}}`;
  }
  const lines = Object.values(type.getFields()).flatMap((field) => {
    if (!Object.hasOwn(value, field.name)) return [];
    if (field.args.some(isRequiredArgument)) return [];
    const inner = selectionOf(
      field.type,
      value[field.name],
      schema,
      `${indent}  `,
    );
    return inner === undefined ? [] : [`${indent}  ${field.name}${inner}`];
  });
  return ` {\n${[`${indent}  __typename`, ...lines].join("\n")}\n${indent}}`;
}

function isComposite(type: GraphQLOutputType): boolean {
  if (isNonNullType(type) || isListType(type)) return isComposite(type.ofType);
  return isCompositeType(type);
}

const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

function sampleBody(
  type: (typeof graphqlTypes)[number],
  { name, args, type: output }: Field,
  value: unknown,
  schema: GraphQLSchema,
) {
  const needed = args.filter(isRequiredArgument);
  const list = (parts: string[]) =>
    parts.length > 0 ? `(${parts.join(", ")})` : "";
  const given = list(needed.map((arg) => `$${arg.name}: ${arg.type}`));
  const passed = list(needed.map((arg) => `${arg.name}: $${arg.name}`));
  const selection =
    selectionOf(output, value, schema, "  ") ?? " {\n    __typename\n  }";
  const variables = needed.map((arg) => [arg.name, sampleInput(arg.type)]);
  return {
    query: `${type} ${capital(name)}${given} {\n  ${name}${passed}${selection}\n}`,
    ...(needed.length > 0 && { variables: Object.fromEntries(variables) }),
  };
}

function draftOf(
  type: (typeof graphqlTypes)[number],
  field: Field,
  schema: GraphQLSchema,
  url: string,
): DraftMock {
  const { name, description } = field;
  const value = outputShape(schema, field.type).sample();
  return {
    mock: {
      method: "POST",
      url,
      graphql: { type, field: name },
      default: "ok",
      responses: {
        ok: {
          ...labelFrom(description ?? ""),
          body: { data: { [name]: value } } as Json,
        },
      },
      check: { body: sampleBody(type, field, value, schema) as Json },
    },
    notes: [],
  };
}

export function mocksOfGraphql(
  schema: GraphQLSchema,
  { url = defaultGraphqlUrl }: GraphqlChoices = {},
): {
  drafts: DraftMock[];
  problems: ImportProblem[];
  graphql: GraphqlSummary;
} {
  const fieldsOf = (type: string) =>
    Object.values(
      schema.getRootType(type as OperationTypeNode)?.getFields() ?? {},
    );
  return {
    drafts: graphqlTypes.flatMap((type) =>
      fieldsOf(type).map((field) => draftOf(type, field, schema, url)),
    ),
    problems: fieldsOf("subscription").map(({ name }) => ({
      place: `subscription ${name}`,
      message: "ยังไม่รองรับ subscription ของ GraphQL",
    })),
    graphql: { url },
  };
}
