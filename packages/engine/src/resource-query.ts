import {
  collectionFor,
  compileSearch,
  foreignKeyOf,
  isStateItem,
  parseFieldPath,
  regexProblem,
  type StateItem,
  valuesAt,
} from "@mockvia/schema";
import { EngineError } from "./engine-error.js";
import type { RequestView } from "./request.js";
import type { Resource } from "./resource.js";

type Query = RequestView["query"];
type Test = (item: StateItem) => boolean;

export interface Page {
  current: number;
  last: number;
}

export interface Listed {
  items: StateItem[];
  total: number | undefined;
  page: Page | undefined;
}

const defaultPageSize = 10;
const operator = /_(gte|lte|ne|like)$/;
const controls = new Set([
  "q",
  "_start",
  "_end",
  "_sort",
  "_order",
  "_page",
  "_limit",
  "_embed",
  "_expand",
]);

const firstOf = (query: Query, name: string) => query.get(name)?.[0] ?? "";

function readField(item: StateItem, name: string): unknown {
  return Object.hasOwn(item, name)
    ? item[name]
    : valuesAt(item, parseFieldPath(name))[0];
}

function isSearched(value: unknown, wanted: string): boolean {
  if (value === null || value === undefined) return false;
  return typeof value === "object"
    ? Object.values(value).some((item) => isSearched(item, wanted))
    : String(value).toLowerCase().includes(wanted);
}

function compileLike(name: string, pattern: string): (text: string) => boolean {
  const problem = regexProblem(pattern);
  if (problem === undefined) return compileSearch(pattern);
  throw new EngineError("QUERY_INVALID", `query ${name}: ${problem}`);
}

function compileFilter(name: string, values: readonly string[]): Test {
  const [, kind] = operator.exec(name) ?? [];
  const field = name.replace(operator, "");
  const checks = values.map((value): ((found: unknown) => boolean) => {
    if (kind === "gte") return (found) => (found as string) >= value;
    if (kind === "lte") return (found) => (found as string) <= value;
    if (kind === "ne") return (found) => String(found) !== value;
    if (kind === "like") {
      const like = compileLike(name, value);
      return (found) => like(String(found));
    }
    return (found) => String(found) === value;
  });
  return (item) => {
    const found = readField(item, field);
    if (found === undefined || found === null) return false;
    return kind === "ne"
      ? checks.every((check) => check(found))
      : checks.some((check) => check(found));
  };
}

function filtersIn(query: Query, items: readonly StateItem[]): Test[] {
  const wanted = firstOf(query, "q").toLowerCase();
  const filters = [...query]
    .filter(
      ([name]) =>
        !controls.has(name) &&
        (operator.test(name) ||
          items.some((item) => readField(item, name) !== undefined)),
    )
    .map(([name, values]) => compileFilter(name, values));
  return wanted === ""
    ? filters
    : [(item) => isSearched(item, wanted), ...filters];
}

const emptiness = (value: unknown) =>
  value === undefined ? 2 : Number(value === null);

function compareValues(left: unknown, right: unknown): number {
  const byEmptiness = emptiness(left) - emptiness(right);
  if (byEmptiness !== 0 || emptiness(left) > 0) return byEmptiness;
  if ((left as string) > (right as string)) return 1;
  return (left as string) < (right as string) ? -1 : 0;
}

function sorted(query: Query, items: StateItem[]): StateItem[] {
  const names = firstOf(query, "_sort").split(",").filter(Boolean);
  const orders = firstOf(query, "_order").toLowerCase().split(",");
  if (names.length === 0) return items;
  return items.toSorted((left, right) => {
    for (const [index, name] of names.entries()) {
      const order = compareValues(
        readField(left, name),
        readField(right, name),
      );
      if (order !== 0) return orders[index] === "desc" ? -order : order;
    }
    return 0;
  });
}

function wholeOf(query: Query, name: string): number | undefined {
  const text = query.get(name)?.[0];
  return text ? Number.parseInt(text, 10) || 0 : undefined;
}

function sliced(query: Query, found: StateItem[]): Listed {
  const page = wholeOf(query, "_page");
  const limit = wholeOf(query, "_limit");
  const start = wholeOf(query, "_start") ?? 0;
  const end = wholeOf(query, "_end");
  const total = found.length;
  if (page !== undefined) {
    const current = Math.max(1, page);
    const size = limit && limit > 0 ? limit : defaultPageSize;
    const items = found.slice((current - 1) * size, current * size);
    const isPart = items.length > 0 && items.length < total;
    const last = Math.ceil(total / size);
    return { items, total, page: isPart ? { current, last } : undefined };
  }
  if (end !== undefined || limit !== undefined) {
    const items = found.slice(start, end ?? start + (limit ?? 0));
    return { items, total, page: undefined };
  }
  return { items: found, total: undefined, page: undefined };
}

export function withRelated(
  resource: Resource,
  collection: string,
  query: Query,
  item: StateItem,
): StateItem {
  const embedded = (query.get("_embed") ?? []).map((name) => {
    const key = foreignKeyOf(collection);
    const others = resource.collection(name)?.list() ?? [];
    return [
      name,
      others.filter((other) => String(other[key]) === String(item.id)),
    ];
  });
  const expanded = (query.get("_expand") ?? []).flatMap((name) => {
    const key = `${name}Id`;
    const found = resource
      .collection(collectionFor(name))
      ?.get(String(item[key]));
    return found ? [[name, found]] : [];
  });
  return { ...item, ...Object.fromEntries([...embedded, ...expanded]) };
}

export function listItems(
  resource: Resource,
  collection: string,
  items: readonly StateItem[],
  query: Query,
): Listed {
  const filters = filtersIn(query, items);
  const found = items.filter((item) => filters.every((test) => test(item)));
  const listed = sliced(query, sorted(query, found));
  return {
    ...listed,
    items: listed.items.map((item) =>
      withRelated(resource, collection, query, item),
    ),
  };
}

export function dependentsOf(
  resource: Resource,
  collection: string,
  id: string,
): { collection: string; id: string }[] {
  const key = foreignKeyOf(collection);
  return [...resource.stores].flatMap(([name, store]) =>
    store.list().flatMap((item) => {
      const reference = isStateItem(item) ? item[key] : undefined;
      return reference !== undefined &&
        reference !== null &&
        String(reference) === id &&
        resource.collection(name)
        ? [{ collection: name, id: String(item.id) }]
        : [];
    }),
  );
}
