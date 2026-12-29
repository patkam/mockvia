import type { FieldNode, FragmentDefinitionNode } from "graphql";
import {
  fieldsIn,
  fragmentsIn,
  type ReadGraphql,
  type SelectedField,
} from "./graphql-request.js";
import { isRepeat } from "./repeat.js";

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);

interface Picking {
  fragments: ReadonlyMap<string, FragmentDefinitionNode>;
  variables: Readonly<JsonObject>;
  missing: Set<string>;
}

type Wish = "yes" | "no" | "maybe";

function wishOf(
  { conditions }: SelectedField,
  variables: Picking["variables"],
): Wish {
  let wish: Wish = "yes";
  for (const { directives = [] } of conditions) {
    for (const { name, arguments: given = [] } of directives) {
      const isSkip = name.value === "skip";
      if (!isSkip && name.value !== "include") continue;
      const value = given[0]?.value;
      const isOn =
        value?.kind === "Variable"
          ? variables[value.name.value]
          : value?.kind === "BooleanValue" && value.value;
      if (typeof isOn !== "boolean") wish = "maybe";
      else if (isOn === isSkip) return "no";
    }
  }
  return wish;
}

function pickObject(
  value: JsonObject,
  fields: readonly SelectedField[],
  picking: Picking,
  path: string,
): JsonObject {
  const groups = new Map<string, { nodes: FieldNode[]; isSure: boolean }>();
  for (const field of fields) {
    const { node, typeName } = field;
    const wish = wishOf(field, picking.variables);
    if (wish === "no") continue;
    const key = node.alias?.value ?? node.name.value;
    const group = groups.get(key) ?? { nodes: [], isSure: false };
    const isOwnType = typeName === undefined || typeName === value.__typename;
    group.nodes.push(node);
    group.isSure ||= isOwnType && wish === "yes";
    groups.set(key, group);
  }
  const picked: JsonObject = {};
  for (const [key, { nodes, isSure }] of groups) {
    const name = nodes[0]?.name.value as string;
    const source = [key, name].find((known) => Object.hasOwn(value, known));
    const inner = path === "" ? key : `${path}.${key}`;
    if (source === undefined) {
      if (isSure) picking.missing.add(inner);
      continue;
    }
    picked[key] = pick(value[source], nodes, picking, inner);
  }
  return picked;
}

function pick(
  value: unknown,
  nodes: readonly FieldNode[],
  picking: Picking,
  path: string,
): unknown {
  const sets = nodes.flatMap(({ selectionSet }) => selectionSet ?? []);
  if (sets.length === 0) return value;
  if (Array.isArray(value)) {
    return value.map((item) => pick(item, nodes, picking, path));
  }
  if (isRepeat(value)) {
    return { ...value, item: pick(value.item, nodes, picking, path) };
  }
  if (!isObject(value)) return value;
  const fields = sets.flatMap((set) => fieldsIn(set, picking.fragments));
  return pickObject(value, fields, picking, path);
}

const rootNames = {
  query: "Query",
  mutation: "Mutation",
  subscription: "Subscription",
} as const;

export function askedAnswer(
  { document, definition, call }: ReadGraphql,
  body: unknown,
): { body: unknown; missing: string[] } {
  const isPickable = isObject(body) && isObject(body.data);
  if (!document || !definition || !isPickable) return { body, missing: [] };
  const fragments = fragmentsIn(document);
  const { variables } = call;
  const picking = { fragments, variables, missing: new Set<string>() };
  const root = {
    __typename: rootNames[definition.operation],
    ...(body.data as JsonObject),
  };
  const fields = fieldsIn(definition.selectionSet, fragments).map((field) => ({
    ...field,
    typeName: undefined,
  }));
  const data = pickObject(root, fields, picking, "");
  return { body: { ...body, data }, missing: [...picking.missing] };
}
