import {
  type DocumentNode,
  type FieldNode,
  type FragmentDefinitionNode,
  Kind,
  type OperationDefinitionNode,
  parse,
  type SelectionNode,
  type SelectionSetNode,
} from "graphql";
import type { GraphqlSettings } from "./mock-file.js";

export type { FieldNode, FragmentDefinitionNode } from "graphql";

export interface GraphqlCall {
  query?: string;
  operationName?: string;
  variables: Record<string, unknown>;
  isPersisted: boolean;
  hash?: string;
}

export interface GraphqlOperation {
  type?: `${OperationDefinitionNode["operation"]}`;
  name?: string;
  fields: string[];
}

export interface ReadGraphql {
  call: GraphqlCall;
  operation: GraphqlOperation;
  document?: DocumentNode;
  definition?: OperationDefinitionNode;
}

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function jsonIn(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
}

export function graphqlBodyInQuery(
  partOf: (name: string) => string | undefined,
): JsonObject | undefined {
  const [query, operationName] = [partOf("query"), partOf("operationName")];
  const extensions = jsonIn(partOf("extensions"));
  if (query === undefined && !isObject(extensions)) return undefined;
  const variables = jsonIn(partOf("variables"));
  return {
    ...(query !== undefined && { query }),
    ...(operationName !== undefined && { operationName }),
    ...(isObject(variables) && { variables }),
    ...(isObject(extensions) && { extensions }),
  };
}

function callIn(body: unknown): GraphqlCall | undefined {
  if (!isObject(body)) return undefined;
  const { query, operationName, variables, extensions } = body;
  const stored = isObject(extensions) ? extensions.persistedQuery : undefined;
  const isPersisted = isObject(stored);
  const hash = isPersisted ? stored.sha256Hash : undefined;
  const isNamed = typeof operationName === "string" && isObject(variables);
  if (typeof query !== "string" && !isPersisted && !isNamed) return undefined;
  return {
    ...(typeof query === "string" && { query }),
    ...(typeof operationName === "string" &&
      operationName !== "" && { operationName }),
    variables: isObject(variables) ? variables : {},
    isPersisted,
    ...(typeof hash === "string" && { hash }),
  };
}

function parsed(query: string | undefined): DocumentNode | undefined {
  if (query === undefined) return undefined;
  try {
    return parse(query, { noLocation: true });
  } catch {
    return undefined;
  }
}

export function fragmentsIn(
  document: DocumentNode,
): Map<string, FragmentDefinitionNode> {
  return new Map(
    document.definitions.flatMap((node) =>
      node.kind === Kind.FRAGMENT_DEFINITION ? [[node.name.value, node]] : [],
    ),
  );
}

export interface SelectedField {
  node: FieldNode;
  typeName: string | undefined;
  conditions: readonly SelectionNode[];
}

export function fieldsIn(
  { selections }: SelectionSetNode,
  fragments: ReadonlyMap<string, FragmentDefinitionNode>,
  typeName?: string,
  conditions: readonly SelectionNode[] = [],
  parents: readonly string[] = [],
): SelectedField[] {
  return selections.flatMap((node): SelectedField[] => {
    const inside = [...conditions, node];
    if (node.kind === Kind.FIELD) {
      return [{ node, typeName, conditions: inside }];
    }
    if (node.kind === Kind.INLINE_FRAGMENT) {
      const name = node.typeCondition?.name.value ?? typeName;
      return fieldsIn(node.selectionSet, fragments, name, inside, parents);
    }
    const name = node.name.value;
    const fragment = fragments.get(name);
    if (!fragment || parents.includes(name)) return [];
    const wanted = fragment.typeCondition.name.value;
    return fieldsIn(fragment.selectionSet, fragments, wanted, inside, [
      ...parents,
      name,
    ]);
  });
}

function definitionIn(
  { definitions }: DocumentNode,
  name: string | undefined,
): OperationDefinitionNode | undefined {
  const operations = definitions.filter(
    (node) => node.kind === Kind.OPERATION_DEFINITION,
  );
  if (name === undefined && operations.length > 1) return undefined;
  return operations.find((node) => !name || node.name?.value === name);
}

export function readGraphql(body: unknown): ReadGraphql | undefined {
  const call = callIn(body);
  if (!call) return undefined;
  const document = parsed(call.query);
  if (call.query !== undefined && !document) return undefined;
  const definition = document && definitionIn(document, call.operationName);
  const name = call.operationName ?? definition?.name?.value;
  const roots =
    document && definition
      ? fieldsIn(definition.selectionSet, fragmentsIn(document))
      : [];
  return {
    call,
    operation: {
      ...(definition && { type: definition.operation }),
      ...(name !== undefined && { name }),
      fields: [...new Set(roots.map(({ node }) => node.name.value))],
    },
    ...(document && { document }),
    ...(definition && { definition }),
  };
}

export function graphqlMatches(
  wanted: GraphqlSettings,
  { type, name, fields }: GraphqlOperation,
): boolean {
  return (
    (wanted.type === undefined || type === undefined || wanted.type === type) &&
    (wanted.operation === undefined || wanted.operation === name) &&
    (wanted.field === undefined || fields.includes(wanted.field))
  );
}

export function graphqlName({
  type,
  operation,
  field,
}: GraphqlSettings): string {
  const name = operation ?? (field === undefined ? undefined : `{ ${field} }`);
  return [type, name].filter(Boolean).join(" ") || "GraphQL";
}

export function operationText({
  type,
  name,
  fields,
}: GraphqlOperation): string {
  const text = name ?? (fields.length > 0 ? `{ ${fields.join(" ")} }` : "");
  return [type, text].filter(Boolean).join(" ") || "GraphQL";
}
