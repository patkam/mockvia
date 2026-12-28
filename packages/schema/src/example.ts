import {
  type Condition,
  type ConditionNode,
  conditionsIn,
  refusedBy,
} from "./conditions.js";
import type { ConditionValue, Matcher } from "./mock-file.js";
import { scalarText } from "./scalar-text.js";

function requirements(nodes: readonly ConditionNode[]): Condition[] {
  return nodes.flatMap((node) => {
    if (node.type !== "group") return [node];
    if (node.match === "all") return requirements(node.conditions);
    const choices = node.conditions.map((choice) => requirements([choice]));
    return choices.find((choice) => choice.every(isKnown)) ?? choices[0] ?? [];
  });
}

const isNot = (value: ConditionValue) => refusedBy(value) !== undefined;

const isKnown = (condition: Condition) =>
  condition.type === "value" &&
  (isNot(condition.value) || scalarText(condition.value) !== undefined);

export function exampleOf(matcher: Matcher): Matcher {
  const needed = requirements(conditionsIn(matcher));
  const pick = (part: "query" | "headers" | "body") => {
    const picked: Record<string, ConditionValue> = {};
    for (const condition of needed) {
      if (condition.type !== "value" || condition.part !== part) continue;
      const { name, value } = condition;
      const isSet =
        Object.hasOwn(picked, name) && scalarText(picked[name]) !== undefined;
      if (!isNot(value) && !isSet) picked[name] = value;
    }
    return Object.keys(picked).length > 0 ? picked : undefined;
  };
  const query = pick("query");
  const headers = pick("headers");
  const fields = pick("body");
  const text = needed.find(({ type }) => type === "text");
  const regex =
    text?.type === "text" && "regex" in text.value ? text.value : undefined;
  const { id, response, check } = matcher;
  return {
    id,
    ...(query && { query }),
    ...(headers && { headers }),
    ...(regex ? { body: regex } : fields && { body: { fields } }),
    ...(response !== undefined && { response }),
    ...(check && { check }),
  };
}
