import {
  type Kind,
  kindOf,
  type Shape,
  type ShapeField,
  type ShapeVariant,
} from "./shape.js";
import { isObject, type JsonObject, listOf } from "./values.js";

interface FlatSchema {
  kinds: ReadonlySet<Kind> | undefined;
  isNullable: boolean;
  fields: ReadonlyMap<string, unknown>;
  required: ReadonlySet<string>;
  isOpen: boolean;
  others: unknown;
  items: unknown;
  hints: readonly JsonObject[];
}

const mostVariants = 32;
const deepestSample = 12;
const roomyDepth = 6;
const roomyValues = 300;
const mostSampledValues = 5000;
const mostSampledItems = 5;

const kindsByType: Readonly<Record<string, Kind>> = {
  string: "string",
  file: "string",
  number: "number",
  integer: "number",
  boolean: "boolean",
  object: "object",
  array: "array",
};

const samplesByFormat: Readonly<Record<string, string>> = {
  "date-time": "2026-01-01T00:00:00Z",
  date: "2026-01-01",
  time: "00:00:00Z",
  duration: "P1D",
  email: "user@example.com",
  hostname: "example.com",
  ipv4: "192.0.2.1",
  ipv6: "2001:db8::1",
  uri: "https://example.com",
  url: "https://example.com",
  uuid: "00000000-0000-4000-8000-000000000000",
  byte: "c3RyaW5n",
};

function kindsOf(schema: JsonObject): ReadonlySet<Kind> | undefined {
  const types = [schema.type].flat().filter((type) => type !== undefined);
  if (types.length > 0) {
    const kinds = types.flatMap((type) => kindsByType[String(type)] ?? []);
    if (kinds.length > 0) return new Set(kinds);
    return types.includes("null") ? new Set(["null"]) : undefined;
  }
  if ("const" in schema) return new Set([kindOf(schema.const)]);
  const values = listOf(schema.enum);
  if (values.length > 0) return new Set(values.map(kindOf));
  if (isObject(schema.properties)) return new Set(["object"]);
  return schema.items === undefined ? undefined : new Set(["array"]);
}

function ownSchema(schema: JsonObject): FlatSchema {
  const { additionalProperties, patternProperties, properties } = schema;
  const fields = Object.entries(isObject(properties) ? properties : {}).filter(
    ([, field]) => !(isObject(field) && field.writeOnly === true),
  );
  return {
    kinds: kindsOf(schema),
    isNullable:
      schema.nullable === true ||
      schema["x-nullable"] === true ||
      [schema.type].flat().includes("null"),
    fields: new Map(fields),
    required: new Set(listOf(schema.required).map(String)),
    isOpen:
      additionalProperties === true ||
      isObject(additionalProperties) ||
      isObject(patternProperties),
    others: isObject(additionalProperties) ? additionalProperties : undefined,
    items: schema.items,
    hints: [schema],
  };
}

function commonKinds(
  left: FlatSchema["kinds"],
  right: FlatSchema["kinds"],
): FlatSchema["kinds"] {
  if (!left || !right) return left ?? right;
  const both = [...left].filter((kind) => right.has(kind));
  return both.length > 0 ? new Set(both) : left;
}

function merge(left: FlatSchema, right: FlatSchema): FlatSchema {
  return {
    kinds: commonKinds(left.kinds, right.kinds),
    isNullable: left.isNullable || right.isNullable,
    fields: new Map([...left.fields, ...right.fields]),
    required: new Set([...left.required, ...right.required]),
    isOpen: left.isOpen || right.isOpen,
    others: left.others ?? right.others,
    items: left.items ?? right.items,
    hints: [...left.hints, ...right.hints],
  };
}

function flatten(
  schema: unknown,
  parents: readonly unknown[] = [],
): FlatSchema[] {
  if (!isObject(schema) || parents.includes(schema)) return [ownSchema({})];
  const inside = [...parents, schema];
  const cross = (variants: FlatSchema[], added: FlatSchema[]) =>
    variants
      .flatMap((variant) => added.map((other) => merge(variant, other)))
      .slice(0, mostVariants);
  let variants = [ownSchema(schema)];
  for (const part of listOf(schema.allOf)) {
    variants = cross(variants, flatten(part, inside));
  }
  for (const choices of [listOf(schema.oneOf), listOf(schema.anyOf)]) {
    if (choices.length === 0) continue;
    variants = cross(
      variants,
      choices.flatMap((choice) => flatten(choice, inside)),
    );
  }
  return variants;
}

function hintOf({ hints }: FlatSchema): { value: unknown } | undefined {
  for (const hint of hints) {
    if (hint.example !== undefined) return { value: hint.example };
    const [example] = listOf(hint.examples);
    if (example !== undefined) return { value: example };
  }
  for (const hint of hints) {
    if (hint.default !== undefined) return { value: hint.default };
    if (hint.const !== undefined) return { value: hint.const };
    const values = listOf(hint.enum);
    if (values.length > 0) return { value: values[0] };
  }
  return undefined;
}

function numberIn(hints: readonly JsonObject[], name: string) {
  return hints
    .map((hint) => hint[name])
    .find((value): value is number => typeof value === "number");
}

function sampleNumber(hints: readonly JsonObject[]): number {
  const least = numberIn(hints, "minimum");
  const most = numberIn(hints, "maximum");
  if (least !== undefined && least > 0) return least;
  return most !== undefined && most < 0 ? most : 0;
}

class Sampler {
  #count = 0;

  sample(schema: unknown, parents: readonly unknown[] = []): unknown {
    this.#count += 1;
    const isTooMuch =
      this.#count > mostSampledValues || parents.length > deepestSample;
    if (isTooMuch || parents.includes(schema)) return undefined;
    const variants = flatten(schema);
    const flat =
      variants.find(({ kinds }) => kinds && !kinds.has("null")) ??
      (variants[0] as FlatSchema);
    const hint = hintOf(flat);
    if (hint) return hint.value;
    const inside = [...parents, schema];
    const [kind] = flat.kinds ?? [];
    switch (kind) {
      case "object":
        return this.#object(flat, inside);
      case "array":
        return this.#array(flat, inside);
      case "string": {
        const format = flat.hints.find((item) => item.format)?.format;
        return samplesByFormat[String(format)] ?? "string";
      }
      case "number":
        return sampleNumber(flat.hints);
      case "boolean":
        return true;
      default:
        return null;
    }
  }

  #object(
    { fields, required }: FlatSchema,
    parents: readonly unknown[],
  ): unknown {
    return Object.fromEntries(
      [...fields].flatMap(([name, field]) => {
        const isRoomy =
          this.#count < roomyValues && parents.length < roomyDepth;
        if (!isRoomy && !required.has(name)) return [];
        const value = this.sample(field, parents);
        return value === undefined ? [] : [[name, value]];
      }),
    );
  }

  #array({ items, hints }: FlatSchema, parents: readonly unknown[]): unknown {
    const wanted = Math.max(numberIn(hints, "minItems") ?? 1, 1);
    const count = Math.min(wanted, mostSampledItems);
    if (items === undefined) return [];
    return Array.from({ length: count }, () =>
      this.sample(items, parents),
    ).filter((item) => item !== undefined);
  }
}

function toVariant(flat: FlatSchema): ShapeVariant {
  const { kinds, isNullable, required, items } = flat;
  const fields = new Map(
    [...flat.fields].map(([name, field]): [string, ShapeField] => [
      name,
      { shape: schemaShape(field), isRequired: required.has(name) },
    ]),
  );
  const isOpen = flat.isOpen || fields.size === 0;
  return {
    kinds,
    isNullable: isNullable || kinds === undefined,
    fields,
    others: isOpen ? schemaShape(flat.others) : undefined,
    items: items === undefined ? undefined : schemaShape(items),
  };
}

export function schemaShape(schema: unknown): Shape {
  let variants: readonly ShapeVariant[] | undefined;
  return {
    variants: () => {
      variants ??= flatten(schema).map(toVariant);
      return variants;
    },
    sample: () => new Sampler().sample(schema),
  };
}
