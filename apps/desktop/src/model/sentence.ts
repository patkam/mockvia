import {
  type Condition,
  type ConditionNode,
  type ConditionValue,
  type GroupMatch,
  refusedBy,
  scalarText,
} from "@mockvia/schema";

export type Phrase =
  | "and"
  | "or"
  | "regex"
  | "notRegex"
  | "exists"
  | "missing"
  | "only"
  | "empty"
  | "filled"
  | "has"
  | "lacks";

export interface PhraseValues {
  name?: string;
  value?: string;
  key?: string;
}

export type Words = (phrase: Phrase, values?: PhraseValues) => string;

const plain = (value: ConditionValue) => {
  const text = scalarText(value);
  return text === "" ? '""' : text;
};

export function valuePhrase(
  words: Words,
  name: string,
  value: ConditionValue,
): string {
  const text = plain(value);
  if (text !== undefined) return `${name} = ${text}`;
  const refused = refusedBy(value);
  if (refused !== undefined) {
    return refused !== null && typeof refused === "object"
      ? words("notRegex", { name, value: refused.regex })
      : `${name} ≠ ${plain(refused)}`;
  }
  const rule = value as { regex: string } | { exists: boolean };
  if ("regex" in rule) return words("regex", { name, value: rule.regex });
  return words(rule.exists ? "exists" : "missing", { name });
}

function partsByName(nodes: readonly ConditionNode[]) {
  const parts = new Map<string, Set<string>>();
  const visit = (node: ConditionNode): void => {
    if (node.type === "group") node.conditions.forEach(visit);
    if (node.type !== "value") return;
    parts.set(node.name, (parts.get(node.name) ?? new Set()).add(node.part));
  };
  nodes.forEach(visit);
  return parts;
}

export function sentenceOf(
  nodes: readonly ConditionNode[],
  words: Words,
): string {
  const parts = partsByName(nodes);
  const nameOf = ({ part, name }: Condition & { type: "value" }) =>
    (parts.get(name)?.size ?? 0) > 1 ? `${part} ${name}` : name;

  const phraseOf = (node: Condition): string => {
    switch (node.type) {
      case "value":
        return valuePhrase(words, nameOf(node), node.value);
      case "text":
        return valuePhrase(words, "body", node.value);
      case "only":
        return words("only");
      case "empty":
        return words(node.empty ? "empty" : "filled");
      case "key":
        return words(node.has ? "has" : "lacks", { key: node.key });
    }
  };

  const plainName = (node: ConditionNode | undefined) =>
    node?.type === "value" && plain(node.value) !== undefined
      ? nameOf(node)
      : undefined;

  const join = (
    conditions: readonly ConditionNode[],
    match: GroupMatch,
  ): string =>
    conditions
      .map((node, index) => {
        if (node.type === "group") {
          const inner = join(node.conditions, node.match);
          const isAlone = conditions.length === 1;
          return isAlone || node.conditions.length === 1 ? inner : `(${inner})`;
        }
        const name = plainName(node);
        const repeats =
          match === "any" &&
          name !== undefined &&
          name === plainName(conditions[index - 1]);
        return repeats && node.type === "value"
          ? (plain(node.value) as string)
          : phraseOf(node);
      })
      .join(` ${words(match === "all" ? "and" : "or")} `);

  return join(nodes, "all");
}
