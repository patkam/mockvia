import { groupsVersion, type RegexCondition } from "./common.js";
import type {
  ConditionValue,
  GroupItem,
  Matcher,
  MatcherGroup,
  MockFile,
} from "./mock-file.js";
import { hasRepeat } from "./repeat.js";
import { templateTexts } from "./template.js";

export type NamedPart = "query" | "headers" | "body";
export type GroupMatch = "all" | "any";

export type Condition =
  | { type: "value"; part: NamedPart; name: string; value: ConditionValue }
  | { type: "text"; value: RegexCondition | { not: RegexCondition } }
  | { type: "only"; names: string[] }
  | { type: "empty"; empty: boolean }
  | { type: "key"; key: string; has: boolean };

export interface ConditionGroup {
  type: "group";
  match: GroupMatch;
  conditions: ConditionNode[];
}

export type ConditionNode = Condition | ConditionGroup;

type Named = Record<string, ConditionValue>;

export function groupOf({ all, any }: MatcherGroup): {
  match: GroupMatch;
  items: GroupItem[];
} {
  return all
    ? { match: "all", items: all }
    : { match: "any", items: any ?? [] };
}

function valuesOf(part: NamedPart, conditions: Named = {}): Condition[] {
  return Object.entries(conditions).map(([name, value]) => ({
    type: "value",
    part,
    name,
    value,
  }));
}

function itemNodes(item: GroupItem): ConditionNode[] {
  if (item.off) return [];
  if (item.all || item.any) return groupNodes(item);
  if (item.text) return [{ type: "text", value: item.text }];
  const { query, header, body, is } = item;
  const value = is as ConditionValue;
  if (query !== undefined) return valuesOf("query", { [query]: value });
  if (header !== undefined) return valuesOf("headers", { [header]: value });
  return valuesOf("body", { [body as string]: value });
}

function groupNodes(group: MatcherGroup): ConditionNode[] {
  const { match, items } = groupOf(group);
  const conditions = items.flatMap(itemNodes);
  return conditions.length > 0 ? [{ type: "group", match, conditions }] : [];
}

function queryNames(nodes: readonly ConditionNode[]): string[] {
  return nodes.flatMap((node) => {
    if (node.type === "group") return queryNames(node.conditions);
    return node.type === "value" && node.part === "query" ? [node.name] : [];
  });
}

function stateNodes({ state = {} }: Matcher): Condition[] {
  const { empty, has, missing } = state;
  return [
    ...(empty === undefined ? [] : [{ type: "empty", empty } as const]),
    ...(has === undefined
      ? []
      : [{ type: "key", key: has, has: true } as const]),
    ...(missing === undefined
      ? []
      : [{ type: "key", key: missing, has: false } as const]),
  ];
}

export function conditionsIn(matcher: Matcher): ConditionNode[] {
  const { query, exactQuery, headers, body, groups = [] } = matcher;
  const wanted = valuesOf("query", query);
  const grouped = groups.flatMap(groupNodes);
  return [
    ...wanted,
    ...(exactQuery
      ? [{ type: "only", names: queryNames([...wanted, ...grouped]) } as const]
      : []),
    ...valuesOf("headers", headers),
    ...(body && "regex" in body
      ? [{ type: "text", value: body } as const]
      : valuesOf("body", body?.fields)),
    ...stateNodes(matcher),
    ...grouped,
  ];
}

export function hasConditions(matcher: Matcher): boolean {
  return conditionsIn(matcher).length > 0;
}

export function isUsed(matcher: Matcher): boolean {
  return matcher.response !== undefined && hasConditions(matcher);
}

export function readsBody(nodes: readonly ConditionNode[]): boolean {
  return nodes.some((node) =>
    node.type === "group"
      ? readsBody(node.conditions)
      : node.type === "text" || (node.type === "value" && node.part === "body"),
  );
}

export function refusedBy(value: ConditionValue) {
  return value !== null && typeof value === "object" && "not" in value
    ? value.not
    : undefined;
}

function needsGroupsVersion({ query, headers, body, off, groups }: Matcher) {
  const fields = body && "fields" in body ? body.fields : undefined;
  return (
    groups !== undefined ||
    [query, headers, fields, off?.query, off?.headers, off?.fields].some(
      (conditions = {}) =>
        Object.values(conditions).some(
          (value) => refusedBy(value) !== undefined,
        ),
    )
  );
}

function usesFake(value: unknown): boolean {
  return (
    hasRepeat(value) ||
    templateTexts(value).some(({ text }) => /\{\{[^}]*\bfake\b/.test(text))
  );
}

export function withVersion(mock: MockFile): MockFile {
  const isNew =
    mock.graphql !== undefined ||
    mock.websocket !== undefined ||
    mock.matchers?.some(needsGroupsVersion) ||
    Object.values(mock.responses).some(
      ({ resource, fake }) => resource || fake,
    ) ||
    usesFake({ responses: mock.responses, matchers: mock.matchers });
  if (!isNew) return mock;
  const { schemaVersion: _schemaVersion, ...rest } = mock;
  return { schemaVersion: groupsVersion, ...rest };
}
