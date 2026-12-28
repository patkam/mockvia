import {
  type Kind,
  kindOf,
  type Shape,
  type ShapeVariant,
} from "@mockvia/importers";
import { isRepeat, parseTemplate } from "@mockvia/schema";

export interface Change {
  kind: "added" | "removed" | "type";
  path: string;
  mock?: string;
  real?: string;
  isOptional?: true;
}

export interface Comparison {
  changes: Change[];
  filled: unknown;
}

type JsonObject = Record<string, unknown>;

export const isDrift = ({ isOptional }: Change) => !isOptional;

function isFilledLater(value: unknown): boolean {
  if (typeof value !== "string" || !value.includes("{{")) return false;
  const parts = parseTemplate(value);
  return parts.length === 1 && typeof parts[0] !== "string";
}

function fieldPath(path: string, name: string): string {
  if (name === "" || /[.[\]]/.test(name)) return `${path}["${name}"]`;
  return path === "" ? name : `${path}.${name}`;
}

export function kindsText(variants: readonly ShapeVariant[]): string {
  const kinds = variants.flatMap(({ kinds: known, isNullable }) => [
    ...(known ?? []),
    ...(known && isNullable ? ["null"] : []),
  ]);
  return [...new Set(kinds)].join(" | ");
}

const same = (value: unknown): Comparison => ({ changes: [], filled: value });

function compareObject(
  value: JsonObject,
  { fields, others }: ShapeVariant,
  path: string,
): Comparison {
  const changes: Change[] = [];
  const entries = Object.entries(value).map(([name, item]) => {
    const inner = fieldPath(path, name);
    const shape = fields.get(name)?.shape ?? others;
    if (!shape) {
      changes.push({ kind: "removed", path: inner, mock: mockKind(item) });
      return [name, item];
    }
    const compared = compare(item, shape, inner);
    changes.push(...compared.changes);
    return [name, compared.filled];
  });
  for (const [name, { shape, isRequired }] of fields) {
    if (Object.hasOwn(value, name)) continue;
    const real = kindsText(shape.variants());
    changes.push({
      kind: "added",
      path: fieldPath(path, name),
      ...(real !== "" && { real }),
      ...(!isRequired && { isOptional: true as const }),
    });
    const sample = shape.sample();
    if (sample !== undefined) entries.push([name, sample]);
  }
  return { changes, filled: Object.fromEntries(entries) };
}

function mockKind(value: unknown): string {
  if (isRepeat(value)) return "array";
  return isFilledLater(value) ? "template" : kindOf(value);
}

function withoutRepeats(changes: readonly Change[]): Change[] {
  const byPlace = new Map<string, Change>();
  for (const change of changes) {
    const key = `${change.kind} ${change.path}`;
    const known = byPlace.get(key);
    if (!known || (known.isOptional && !change.isOptional)) {
      byPlace.set(key, change);
    }
  }
  return [...byPlace.values()];
}

function compareVariant(
  value: unknown,
  variant: ShapeVariant,
  path: string,
): Comparison {
  if (Array.isArray(value)) {
    const { items } = variant;
    if (!items) return same(value);
    const compared = value.map((item) => compare(item, items, `${path}[*]`));
    return {
      changes: withoutRepeats(compared.flatMap(({ changes }) => changes)),
      filled: compared.map(({ filled }) => filled),
    };
  }
  return value !== null && typeof value === "object"
    ? compareObject(value as JsonObject, variant, path)
    : same(value);
}

function accepts({ kinds, isNullable }: ShapeVariant, kind: Kind): boolean {
  return !kinds || kinds.has(kind) || (isNullable !== false && kind === "null");
}

export function compare(value: unknown, shape: Shape, path = ""): Comparison {
  if (isFilledLater(value)) return same(value);
  if (isRepeat(value)) {
    const { changes, filled } = compare([value.item], shape, path);
    const [item] = filled as unknown[];
    return { changes, filled: { ...value, item } };
  }
  const kind = kindOf(value);
  const variants = shape.variants();
  const fitting = variants.filter((variant) => accepts(variant, kind));
  if (fitting.length === 0) {
    const real = kindsText(variants);
    return {
      changes: [{ kind: "type", path, mock: kind, real }],
      filled: value,
    };
  }
  const weigh = ({ changes }: Comparison) =>
    changes.filter(isDrift).length * 1000 + changes.length;
  return fitting
    .map((variant) => compareVariant(value, variant, path))
    .reduce((best, next) => (weigh(next) < weigh(best) ? next : best));
}
