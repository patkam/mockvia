export type Kind =
  "string" | "number" | "boolean" | "object" | "array" | "null";

export interface ShapeField {
  shape: Shape;
  isRequired: boolean;
}

export interface ShapeVariant {
  kinds: ReadonlySet<Kind> | undefined;
  isNullable: boolean | undefined;
  fields: ReadonlyMap<string, ShapeField>;
  others: Shape | undefined;
  items: Shape | undefined;
}

export interface Shape {
  variants(): readonly ShapeVariant[];
  sample(): unknown;
}

export function kindOf(value: unknown): Kind {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) return "array";
  switch (typeof value) {
    case "string":
      return "string";
    case "boolean":
      return "boolean";
    case "object":
      return "object";
    default:
      return "number";
  }
}
