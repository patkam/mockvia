import {
  type Kind,
  kindOf,
  type Shape,
  type ShapeField,
  type ShapeVariant,
} from "@mockvia/importers";

type JsonObject = Record<string, unknown>;

const anything: ShapeVariant = {
  kinds: undefined,
  isNullable: true,
  fields: new Map(),
  others: { variants: () => [anything], sample: () => null },
  items: undefined,
};

function fieldsOf(objects: readonly JsonObject[]): Map<string, ShapeField> {
  const values = new Map<string, unknown[]>();
  for (const object of objects) {
    for (const [name, value] of Object.entries(object)) {
      const known = values.get(name);
      if (known) known.push(value);
      else values.set(name, [value]);
    }
  }
  return new Map(
    [...values].map(([name, found]) => [
      name,
      { shape: jsonShape(found), isRequired: found.length === objects.length },
    ]),
  );
}

function variantOf(kind: Kind, values: readonly unknown[]): ShapeVariant {
  const items = kind === "array" ? values.flat(1) : [];
  return {
    kinds: new Set([kind]),
    isNullable: undefined,
    fields: kind === "object" ? fieldsOf(values as JsonObject[]) : new Map(),
    others: undefined,
    items: items.length > 0 ? jsonShape(items) : undefined,
  };
}

export function jsonShape(values: readonly unknown[]): Shape {
  let variants: readonly ShapeVariant[] | undefined;
  const known = values.filter((value) => value !== null);
  return {
    variants: () => {
      variants ??=
        known.length === 0
          ? [anything]
          : [...Map.groupBy(known, kindOf)].map(([kind, found]) =>
              variantOf(kind, found),
            );
      return variants;
    },
    sample: () => known[0] ?? null,
  };
}
