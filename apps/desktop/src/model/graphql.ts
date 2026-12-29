import {
  type GraphqlSettings,
  type GroupItem,
  graphqlBodyInQuery,
  graphqlTypes,
  type Matcher,
  type MatcherGroup,
  type MockFile,
  type ReadGraphql,
  readGraphql,
} from "@mockvia/schema";
import { readJson, writeJson } from "./json-text.js";

export const graphqlKinds = ["any", ...graphqlTypes] as const;
export type GraphqlKind = (typeof graphqlKinds)[number];

export interface GraphqlDraft {
  kind: GraphqlKind;
  operation: string;
  field: string;
}

export interface GraphqlTest {
  query: string;
  operationName: string;
  variables: string;
}

type Json = NonNullable<NonNullable<MockFile["check"]>["body"]>;

const inVariables = "variables.";
const inRequest = "$request.";

export const isInRequest = (name: string) => name.startsWith(inRequest);

const shownName = (path: string) =>
  path.startsWith(inVariables)
    ? path.slice(inVariables.length)
    : `${inRequest}${path}`;

export const variablePath = (name: string) =>
  isInRequest(name) ? name.slice(inRequest.length) : `${inVariables}${name}`;

type Rename = (name: string) => string;

function renamed<Value>(
  values: Record<string, Value>,
  rename: Rename,
): Record<string, Value> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [rename(name), value]),
  );
}

function renamedItem(item: GroupItem, rename: Rename): GroupItem {
  if (item.all || item.any) return renamedGroup(item, rename) as GroupItem;
  return item.body === undefined ? item : { ...item, body: rename(item.body) };
}

function renamedGroup(group: MatcherGroup, rename: Rename): MatcherGroup {
  const inside = (items: readonly GroupItem[]) =>
    items.map((item) => renamedItem(item, rename));
  return {
    ...group,
    ...(group.all && { all: inside(group.all) }),
    ...(group.any && { any: inside(group.any) }),
  } as MatcherGroup;
}

function withNames(matcher: Matcher, rename: Rename): Matcher {
  const { body, off, notes, groups } = matcher;
  const part = <Part extends { fields?: Record<string, unknown> }>(
    given: Part,
  ): Part =>
    given.fields ? { ...given, fields: renamed(given.fields, rename) } : given;
  return {
    ...matcher,
    ...(body && "fields" in body && { body: part(body) }),
    ...(off && { off: part(off) }),
    ...(notes && { notes: part(notes) }),
    ...(groups && {
      groups: groups.map((group) => renamedGroup(group, rename)),
    }),
  };
}

export const shownMatcher = (matcher: Matcher) => withNames(matcher, shownName);
export const writtenMatcher = (matcher: Matcher) =>
  withNames(matcher, variablePath);

export function graphqlDraft({
  type,
  operation = "",
  field = "",
}: GraphqlSettings): GraphqlDraft {
  return { kind: type ?? "any", operation, field };
}

export function graphqlFile({
  kind,
  operation,
  field,
}: GraphqlDraft): GraphqlSettings {
  return {
    ...(kind !== "any" && { type: kind }),
    ...(operation.trim() !== "" && { operation: operation.trim() }),
    ...(field.trim() !== "" && { field: field.trim() }),
  };
}

interface Sent {
  method: string;
  url: string;
  body: string;
}

export function readSent({ method, url, body }: Sent): ReadGraphql | undefined {
  if (method.toUpperCase() === "GET") {
    const values = new URLSearchParams(url.split(/\?(.*)/s)[1]);
    return readGraphql(
      graphqlBodyInQuery((name) => values.get(name) ?? undefined),
    );
  }
  const read = readJson(body);
  return read.ok ? readGraphql(read.value) : undefined;
}

export function settingsOfSent({
  operation: { type, name, fields },
}: ReadGraphql): GraphqlDraft | undefined {
  if (type === "subscription") return undefined;
  return {
    kind: type ?? "any",
    operation: name ?? "",
    field: name === undefined ? (fields[0] ?? "") : "",
  };
}

export function testOfSent({
  call: { query = "", operationName = "", variables },
}: ReadGraphql): GraphqlTest {
  return { query, operationName, variables: writeJson(variables) };
}

export function variablesIn(text: string): object | undefined {
  if (text.trim() === "") return {};
  const read = readJson(text);
  return read.ok && read.value !== null && typeof read.value === "object"
    ? read.value
    : undefined;
}

export function bodyOfTest({
  query,
  operationName,
  variables,
}: GraphqlTest): Json {
  const isKnown = readGraphql({ query })?.definition !== undefined;
  return {
    ...(query.trim() !== "" && { query }),
    ...(operationName !== "" && !isKnown && { operationName }),
    variables: variablesIn(variables) ?? {},
  } as Json;
}

export const isUnreadable = ({ query }: GraphqlTest) =>
  query.trim() !== "" && readGraphql({ query }) === undefined;

const nameInGraphql = /^[A-Za-z_]\w*$/;

export const isGraphqlName = (text: string) =>
  text.trim() === "" || nameInGraphql.test(text.trim());

function selectionOf(value: unknown, indent: string): string {
  if (Array.isArray(value)) return selectionOf(value[0], indent);
  if (value === null || typeof value !== "object") return "";
  if ("$repeat" in value && "item" in value) {
    return selectionOf(value.item, indent);
  }
  const lines = Object.entries(value)
    .filter(([name]) => nameInGraphql.test(name))
    .map(
      ([name, item]) => `${indent}  ${name}${selectionOf(item, `${indent}  `)}`,
    );
  if (lines.length === 0) return ` { __typename }`;
  return ` {\n${lines.join("\n")}\n${indent}}`;
}

export function queryFor(
  { kind, operation, field }: GraphqlDraft,
  body: string,
): string {
  const read = readJson(body);
  const { data } = (read.ok && read.value ? read.value : {}) as {
    data?: unknown;
  };
  const known = data !== null && typeof data === "object" ? data : {};
  const wanted = field.trim();
  const asked =
    wanted === "" || wanted in known ? known : { ...known, [wanted]: null };
  const words = [kind === "any" ? "query" : kind, operation.trim()];
  return `${words.filter(Boolean).join(" ")}${selectionOf(asked, "")}`;
}
