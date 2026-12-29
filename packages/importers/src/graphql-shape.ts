import {
  type FieldNode,
  type FragmentDefinitionNode,
  fieldsIn,
} from "@mockvia/schema";
import {
  type GraphQLCompositeType,
  type GraphQLField,
  type GraphQLLeafType,
  type GraphQLObjectType,
  type GraphQLOutputType,
  type GraphQLSchema,
  isAbstractType,
  isCompositeType,
  isEnumType,
  isListType,
  isNonNullType,
} from "graphql";
import type { Kind, Shape, ShapeField, ShapeVariant } from "./shape.js";

export interface Selected {
  nodes: readonly FieldNode[];
  fragments: ReadonlyMap<string, FragmentDefinitionNode>;
}

const mostDepth = 5;
const roomyValues = 200;

const scalarKinds: Readonly<Record<string, Kind>> = {
  String: "string",
  ID: "string",
  Int: "number",
  Float: "number",
  Boolean: "boolean",
};

const scalarSamples: Readonly<Record<string, unknown>> = {
  String: "string",
  ID: "1",
  Int: 1,
  Float: 1.5,
  Boolean: true,
};

const samplesByName: readonly [name: RegExp, sample: unknown][] = [
  [/^date$/i, "2026-01-01"],
  [/date|timestamp|instant/i, "2026-01-01T00:00:00Z"],
  [/^(local)?time$/i, "00:00:00"],
  [/email/i, "user@example.com"],
  [/ur[il]$/i, "https://example.com"],
  [/uuid|guid/i, "00000000-0000-4000-8000-000000000000"],
  [/json|object|map$/i, {}],
  [/int|long|decimal|money|number|float|double/i, 1],
];

const base: Omit<ShapeVariant, "kinds" | "isNullable"> = {
  fields: new Map(),
  others: undefined,
  items: undefined,
};

export const anyShape: Shape = {
  variants: () => [
    { ...base, kinds: undefined, isNullable: true, others: anyShape },
  ],
  sample: () => null,
};

export function fixedShape(kind: Kind, value: unknown): Shape {
  return {
    variants: () => [{ ...base, kinds: new Set([kind]), isNullable: false }],
    sample: () => value,
  };
}

export function leafSample(type: GraphQLLeafType): unknown {
  if (isEnumType(type)) return type.getValues()[0]?.name;
  if (Object.hasOwn(scalarSamples, type.name)) return scalarSamples[type.name];
  const [, sample = "string"] =
    samplesByName.find(([name]) => name.test(type.name)) ?? [];
  return sample;
}

export function objectTypesOf(
  type: GraphQLCompositeType,
  schema: GraphQLSchema,
): readonly GraphQLObjectType[] {
  return isAbstractType(type) ? schema.getPossibleTypes(type) : [type];
}

class Sampler {
  #count = 0;

  constructor(readonly schema: GraphQLSchema) {}

  sample(
    type: GraphQLOutputType,
    parents: readonly GraphQLObjectType[] = [],
  ): unknown {
    this.#count += 1;
    if (isNonNullType(type)) return this.sample(type.ofType, parents);
    if (isListType(type)) {
      const item = this.sample(type.ofType, parents);
      return item === null || item === undefined ? [] : [item];
    }
    if (!isCompositeType(type)) return leafSample(type);
    const [own] = objectTypesOf(type, this.schema);
    if (!own) return null;
    const isClosed =
      parents.includes(own) ||
      parents.length >= mostDepth ||
      this.#count > roomyValues;
    return this.#object(own, isClosed, [...parents, own]);
  }

  #object(
    type: GraphQLObjectType,
    isClosed: boolean,
    parents: readonly GraphQLObjectType[],
  ): Record<string, unknown> {
    const fields = Object.values(type.getFields()).flatMap(
      ({ name, type: inner }): [string, unknown][] => {
        if (!isClosed || !isDeep(inner)) {
          return [[name, this.sample(inner, parents)]];
        }
        const shown = isNonNullType(inner) ? inner.ofType : inner;
        if (isListType(shown)) return [[name, []]];
        return isNonNullType(inner) ? [] : [[name, null]];
      },
    );
    return Object.fromEntries([["__typename", type.name], ...fields]);
  }
}

function isDeep(type: GraphQLOutputType): boolean {
  if (isNonNullType(type) || isListType(type)) return isDeep(type.ofType);
  return isCompositeType(type);
}

function allFields(
  type: GraphQLObjectType,
  schema: GraphQLSchema,
): Map<string, ShapeField> {
  const fields = Object.values(type.getFields()).map(
    ({ name, type: inner }): [string, ShapeField] => [
      name,
      { shape: outputShape(schema, inner), isRequired: false },
    ],
  );
  const shape = fixedShape("string", type.name);
  return new Map([["__typename", { shape, isRequired: false }], ...fields]);
}

function selectedFields(
  type: GraphQLObjectType,
  schema: GraphQLSchema,
  { nodes, fragments }: Selected,
): Map<string, ShapeField> {
  const isOwn = (name: string | undefined) => {
    const wanted = name === undefined ? type : schema.getType(name);
    return (
      wanted === type ||
      (isAbstractType(wanted) && schema.isSubType(wanted, type))
    );
  };
  const groups = new Map<string, { nodes: FieldNode[]; isSure: boolean }>();
  for (const { selectionSet } of nodes) {
    if (!selectionSet) continue;
    for (const field of fieldsIn(selectionSet, fragments)) {
      if (!isOwn(field.typeName)) continue;
      const { node, conditions } = field;
      const name = node.alias?.value ?? node.name.value;
      const group = groups.get(name) ?? { nodes: [], isSure: false };
      group.nodes.push(node);
      group.isSure ||= conditions.every(
        ({ directives = [] }) => directives.length === 0,
      );
      groups.set(name, group);
    }
  }
  return new Map(
    [...groups].flatMap(([key, group]): [string, ShapeField][] => {
      const name = group.nodes[0]?.name.value as string;
      const field: GraphQLField<unknown, unknown> | undefined =
        type.getFields()[name];
      if (!field && name !== "__typename") return [];
      const shape = field
        ? outputShape(schema, field.type, { nodes: group.nodes, fragments })
        : fixedShape("string", type.name);
      return [[key, { shape, isRequired: group.isSure }]];
    }),
  );
}

function variantsOf(
  type: GraphQLOutputType,
  schema: GraphQLSchema,
  selected: Selected | undefined,
): ShapeVariant[] {
  if (isNonNullType(type)) {
    return variantsOf(type.ofType, schema, selected).map((variant) => ({
      ...variant,
      isNullable: false,
    }));
  }
  if (isListType(type)) {
    const items = outputShape(schema, type.ofType, selected);
    return [{ ...base, kinds: new Set(["array"]), isNullable: true, items }];
  }
  if (!isCompositeType(type)) {
    const kind = isEnumType(type) ? "string" : scalarKinds[type.name];
    return kind
      ? [{ ...base, kinds: new Set([kind]), isNullable: true }]
      : [...anyShape.variants()];
  }
  return objectTypesOf(type, schema).map((own) => ({
    ...base,
    kinds: new Set(["object"]),
    isNullable: true,
    fields: selected
      ? selectedFields(own, schema, selected)
      : allFields(own, schema),
  }));
}

function selectedSample(
  type: GraphQLOutputType,
  schema: GraphQLSchema,
  selected: Selected,
): unknown {
  if (isNonNullType(type)) return selectedSample(type.ofType, schema, selected);
  if (isListType(type)) return [selectedSample(type.ofType, schema, selected)];
  if (!isCompositeType(type)) return leafSample(type);
  const [own] = objectTypesOf(type, schema);
  if (!own) return null;
  const fields = selectedFields(own, schema, selected);
  return Object.fromEntries(
    [...fields].map(([name, { shape }]) => [name, shape.sample()]),
  );
}

export function outputShape(
  schema: GraphQLSchema,
  type: GraphQLOutputType,
  selected?: Selected,
): Shape {
  let variants: readonly ShapeVariant[] | undefined;
  return {
    variants: () => {
      variants ??= variantsOf(type, schema, selected);
      return variants;
    },
    sample: () =>
      selected
        ? selectedSample(type, schema, selected)
        : new Sampler(schema).sample(type),
  };
}
