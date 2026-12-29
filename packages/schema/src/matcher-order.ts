import type { RegexCondition } from "./common.js";
import {
  type Condition,
  type ConditionNode,
  conditionsIn,
  isUsed,
  refusedBy,
} from "./conditions.js";
import type { ConditionValue, Matcher } from "./mock-file.js";
import { compileRegex } from "./regex.js";
import { scalarText } from "./scalar-text.js";

const mostCases = 64;

type Case = readonly Condition[];

function guarantees(narrow: ConditionValue, wide: ConditionValue): boolean {
  const refused = refusedBy(wide);
  const alsoRefused = refusedBy(narrow);
  if (alsoRefused !== undefined) {
    return refused !== undefined && guarantees(refused, alsoRefused);
  }
  const narrowText = scalarText(narrow);
  if (wide === null || typeof wide !== "object") {
    return narrowText === scalarText(wide);
  }
  const rule = narrow as Partial<RegexCondition> & { exists?: boolean };
  if (refused !== undefined) return rule?.exists === false;
  if ("exists" in wide) {
    const present = narrowText !== undefined || rule.exists !== false;
    return present === wide.exists;
  }
  const { regex, ignoreCase } = wide as RegexCondition;
  if (narrowText !== undefined) {
    return compileRegex(wide as RegexCondition).test(narrowText);
  }
  return rule.regex === regex && (ignoreCase === true || !rule.ignoreCase);
}

const nameOf = ({ part, name }: Condition & { type: "value" }) =>
  part === "headers" ? name.toLowerCase() : name;

function implies(known: Condition, wanted: Condition): boolean {
  if (known.type === "value" && wanted.type === "value") {
    return (
      known.part === wanted.part &&
      nameOf(known) === nameOf(wanted) &&
      guarantees(known.value, wanted.value)
    );
  }
  if (known.type === "text" && wanted.type === "text") {
    return guarantees(known.value, wanted.value);
  }
  if (known.type === "only" && wanted.type === "only") {
    return known.names.every((name) => wanted.names.includes(name));
  }
  return JSON.stringify(known) === JSON.stringify(wanted);
}

function holds(known: Case, wanted: ConditionNode): boolean {
  if (wanted.type !== "group") {
    return known.some((condition) => implies(condition, wanted));
  }
  return wanted.match === "all"
    ? wanted.conditions.every((node) => holds(known, node))
    : wanted.conditions.some((node) => holds(known, node));
}

function choicesOf(node: ConditionNode): Case[] | undefined {
  if (node.type !== "group") return [[node]];
  if (node.match === "all") return casesOf(node.conditions);
  const choices = node.conditions.map((choice) => casesOf([choice]));
  return choices.every((choice) => choice !== undefined)
    ? choices.flat()
    : undefined;
}

function casesOf(nodes: readonly ConditionNode[]): Case[] | undefined {
  let cases: Case[] = [[]];
  for (const node of nodes) {
    const next = choicesOf(node);
    if (!next || cases.length * next.length > mostCases) return undefined;
    cases = cases.flatMap((before) =>
      next.map((after) => [...before, ...after]),
    );
  }
  return cases;
}

export interface ShadowedMatcher {
  index: number;
  by: string;
}

export function shadowedMatchers(
  matchers: readonly Matcher[],
): ShadowedMatcher[] {
  return matchers.flatMap((matcher, index) => {
    if (!isUsed(matcher)) return [];
    const cases = casesOf(conditionsIn(matcher));
    const wider = matchers
      .slice(0, index)
      .find(
        (other) =>
          isUsed(other) &&
          other.when === matcher.when &&
          cases?.every((known) =>
            conditionsIn(other).every((wanted) => holds(known, wanted)),
          ),
      );
    return wider ? [{ index, by: wider.id }] : [];
  });
}
