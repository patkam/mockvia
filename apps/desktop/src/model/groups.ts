import {
  type GroupItem,
  type GroupMatch,
  groupOf,
  type MatcherGroup,
} from "@mockvia/schema";
import {
  conditionOf,
  isNamed,
  newKey,
  newRow,
  type Row,
  type RowKind,
  rowOf,
} from "./rows.js";

export const conditionSources = ["query", "header", "body", "text"] as const;
export type ConditionSource = (typeof conditionSources)[number];

export interface ConditionDraft {
  type: "condition";
  key: number;
  source: ConditionSource;
  row: Row;
}

export interface GroupDraft {
  type: "group";
  key: number;
  match: GroupMatch;
  items: ItemDraft[];
}

export type ItemDraft = ConditionDraft | GroupDraft;

export const operators = [
  "is",
  "not",
  "regex",
  "notRegex",
  "exists",
  "missing",
] as const;
export type Operator = (typeof operators)[number];

export function operatorOf({ kind, not }: Row): Operator {
  if (kind === "is") return not ? "not" : "is";
  if (kind === "regex") return not ? "notRegex" : "regex";
  return kind;
}

const kinds: Readonly<Record<Operator, { kind: RowKind; not: boolean }>> = {
  is: { kind: "is", not: false },
  not: { kind: "is", not: true },
  regex: { kind: "regex", not: false },
  notRegex: { kind: "regex", not: true },
  exists: { kind: "exists", not: false },
  missing: { kind: "missing", not: false },
};

export const operatorsFor = (source: ConditionSource): readonly Operator[] =>
  source === "text" ? ["regex", "notRegex"] : operators;

export function withOperator(
  item: ConditionDraft,
  operator: Operator,
): ConditionDraft {
  return { ...item, row: { ...item.row, ...kinds[operator] } };
}

export function withSource(
  item: ConditionDraft,
  source: ConditionSource,
): ConditionDraft {
  const next = { ...item, source };
  return source === "text" && item.row.kind !== "regex"
    ? withOperator(next, "regex")
    : next;
}

export function newCondition(
  source: ConditionSource = "query",
): ConditionDraft {
  return { type: "condition", key: newKey(), source, row: newRow() };
}

export function newGroup(match: GroupMatch = "any"): GroupDraft {
  return { type: "group", key: newKey(), match, items: [newCondition()] };
}

function itemDraft(item: GroupItem): ItemDraft {
  if (item.all || item.any) return groupDraft(item);
  const { query, header, body, text, is = null, off = false, note = "" } = item;
  const [source, name, value] =
    text !== undefined
      ? (["text", "", text] as const)
      : query !== undefined
        ? (["query", query, is] as const)
        : header !== undefined
          ? (["header", header, is] as const)
          : (["body", body as string, is] as const);
  const row = { ...rowOf(name, value), on: !off, note };
  return { type: "condition", key: newKey(), source, row };
}

export function groupDraft(file: MatcherGroup): GroupDraft {
  const { match, items } = groupOf(file);
  return { type: "group", key: newKey(), match, items: items.map(itemDraft) };
}

export const isFilled = ({ source, row }: ConditionDraft) =>
  source === "text" ? row.value !== "" : isNamed(row);

function itemFile(item: ItemDraft): GroupItem[] {
  if (item.type === "group") return groupFile(item) as GroupItem[];
  if (!isFilled(item)) return [];
  const { source, row } = item;
  const value = conditionOf(row);
  const condition =
    source === "text"
      ? { text: value as GroupItem["text"] }
      : { [source]: row.name.trim(), is: value };
  return [
    {
      ...condition,
      ...(!row.on && { off: true }),
      ...(row.note.trim() !== "" && { note: row.note.trim() }),
    } as GroupItem,
  ];
}

export function groupFile({ match, items }: GroupDraft): MatcherGroup[] {
  const written = items.flatMap(itemFile);
  return written.length > 0 ? [{ [match]: written }] : [];
}

export function conditionsWithin(
  groups: readonly ItemDraft[],
): ConditionDraft[] {
  return groups.flatMap((item) =>
    item.type === "group" ? conditionsWithin(item.items) : [item],
  );
}
