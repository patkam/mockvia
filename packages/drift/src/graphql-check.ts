import {
  anyShape,
  fixedShape,
  outputShape,
  type Selected,
  type Shape,
  type ShapeField,
} from "@mockvia/importers";
import {
  askedAnswer,
  type FragmentDefinitionNode,
  fragmentsIn,
  type GraphqlSettings,
  graphqlTypes,
  type MockFile,
  type MockResponse,
  type ReadGraphql,
  readGraphql,
} from "@mockvia/schema";
import {
  type GraphQLObjectType,
  type GraphQLSchema,
  type OperationTypeNode,
  validate,
} from "graphql";
import {
  type Finding,
  faultFinding,
  found,
  stale,
  unchecked,
} from "./check.js";
import { compare } from "./compare.js";
import { mockBody } from "./mock-body.js";

type JsonObject = Record<string, unknown>;

export type FoundShape = { shape: Shape } | { finding: Finding };

const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function objectShape(
  fields: Record<string, ShapeField>,
  others?: Shape,
): Shape {
  const shown = Object.entries(fields);
  return {
    variants: () => [
      {
        kinds: new Set(["object"]),
        isNullable: false,
        fields: new Map(shown),
        others,
        items: undefined,
      },
    ],
    sample: () =>
      Object.fromEntries(
        shown
          .filter(([, { isRequired }]) => isRequired)
          .map(([name, { shape }]) => [name, shape.sample()]),
      ),
  };
}

const errorShape = objectShape(
  { message: { shape: fixedShape("string", "error"), isRequired: true } },
  anyShape,
);

const errorsShape: Shape = {
  variants: () => [
    {
      kinds: new Set(["array"]),
      isNullable: false,
      fields: new Map(),
      others: undefined,
      items: errorShape,
    },
  ],
  sample: () => [errorShape.sample()],
};

const optionalParts = { errors: errorsShape, extensions: anyShape };

function answerShape(data: Shape, body: JsonObject): Shape {
  const parts = Object.entries(optionalParts)
    .filter(([name]) => Object.hasOwn(body, name))
    .map(([name, shape]) => [name, { shape, isRequired: false }]);
  const isRequired = !Object.hasOwn(body, "errors");
  return objectShape({
    data: { shape: data, isRequired },
    ...Object.fromEntries(parts),
  });
}

function rootsOf(
  schema: GraphQLSchema,
  { type }: GraphqlSettings,
): GraphQLObjectType[] {
  const types = type === undefined ? graphqlTypes : [type];
  return types.flatMap(
    (name) => schema.getRootType(name as OperationTypeNode) ?? [],
  );
}

function byField(
  schema: GraphQLSchema,
  settings: GraphqlSettings,
  field: string,
): FoundShape {
  const [found] = rootsOf(schema, settings).flatMap(
    (root) => root.getFields()[field] ?? [],
  );
  if (!found) {
    const name = `${settings.type ?? "query หรือ mutation"} ${field}`;
    return { finding: stale(`GraphQL schema ไม่มี ${name} แล้ว`) };
  }
  const shape = outputShape(schema, found.type);
  return { shape: objectShape({ [field]: { shape, isRequired: true } }) };
}

function byQuery(
  schema: GraphQLSchema,
  { document, definition }: ReadGraphql,
): FoundShape | undefined {
  if (!document || !definition) return undefined;
  const [problem] = validate(schema, document);
  if (problem) {
    const message = `query ตัวอย่างไม่ตรงกับ GraphQL schema แล้ว: ${problem.message}`;
    return { finding: stale(message) };
  }
  const root = schema.getRootType(definition.operation) as GraphQLObjectType;
  const fragments: ReadonlyMap<string, FragmentDefinitionNode> =
    fragmentsIn(document);
  const { selectionSet } = definition;
  const node = { kind: "Field", name: definition.name, selectionSet };
  const nodes = [node] as unknown as Selected["nodes"];
  return { shape: outputShape(schema, root, { nodes, fragments }) };
}

function byKeys(
  schema: GraphQLSchema,
  settings: GraphqlSettings,
  data: unknown,
): FoundShape {
  const roots = rootsOf(schema, settings);
  const keys = isObject(data) ? Object.keys(data) : [];
  const fields = keys
    .filter((key) => key !== "__typename")
    .map((key) => {
      const [field] = roots.flatMap((root) => root.getFields()[key] ?? []);
      return { key, field };
    });
  const unknown = fields.find(({ field }) => !field);
  if (unknown) {
    const reason = `GraphQL schema ไม่มี ${unknown.key} ถ้าเป็น alias ให้ใส่ query ตัวอย่างก่อน`;
    return { finding: unchecked(reason) };
  }
  const shapes = fields.flatMap(({ key, field }): [string, ShapeField][] =>
    field
      ? [[key, { shape: outputShape(schema, field.type), isRequired: true }]]
      : [],
  );
  const typeName = { shape: fixedShape("string", "Query"), isRequired: false };
  return {
    shape: objectShape({ __typename: typeName, ...Object.fromEntries(shapes) }),
  };
}

export function graphqlAnswer(
  mock: MockFile,
  response: MockResponse,
  schema: GraphQLSchema,
): FoundShape {
  const settings = mock.graphql ?? {};
  const body = mockBody(response);
  const written =
    body.type === "json" && isObject(body.value) ? body.value : {};
  const read = readGraphql(mock.check?.body);
  const wanted =
    settings.field === undefined
      ? ((read && byQuery(schema, read)) ??
        byKeys(schema, settings, written.data))
      : byField(schema, settings, settings.field);
  if ("finding" in wanted) return wanted;
  const { shape } = wanted;
  const nullable: Shape = {
    ...shape,
    variants: () =>
      shape.variants().map((variant) => ({ ...variant, isNullable: true })),
  };
  return { shape: answerShape(nullable, written) };
}

export const askedOf = (read: ReadGraphql | undefined, body: unknown) =>
  read ? askedAnswer(read, body).body : body;

export function checkWithGraphql(
  mock: MockFile,
  response: MockResponse,
  schema: GraphQLSchema,
): Finding {
  const answer = graphqlAnswer(mock, response, schema);
  if ("finding" in answer) return answer.finding;
  const fault = faultFinding(response);
  if (fault) return fault;
  const { status = 200 } = response;
  if (status < 200 || status >= 300) {
    return unchecked(`GraphQL schema ไม่ได้ระบุคำตอบของ status ${status}`);
  }
  const body = mockBody(response);
  const read =
    mock.graphql?.field === undefined
      ? readGraphql(mock.check?.body)
      : undefined;
  return body.type === "json"
    ? found(compare(askedOf(read, body.value), answer.shape).changes)
    : found([{ kind: "type", path: "", mock: body.type, real: "object" }]);
}
