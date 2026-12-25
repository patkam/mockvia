import type { RegexCondition } from "./common.js";
import type { ConditionValue, Matcher } from "./mock-file.js";
import { compileRegex } from "./regex.js";
import { scalarText } from "./scalar-text.js";

type Conditions = Record<string, ConditionValue>;

export function isUsed(matcher: Matcher): boolean {
  return matcher.response !== undefined && hasConditions(matcher);
}

export function hasConditions({
  query = {},
  exactQuery = false,
  headers = {},
  body,
  state,
}: Matcher): boolean {
  return (
    exactQuery ||
    body !== undefined ||
    state !== undefined ||
    Object.keys(query).length > 0 ||
    Object.keys(headers).length > 0
  );
}

function guarantees(narrow: ConditionValue, wide: ConditionValue): boolean {
  const narrowText = scalarText(narrow);
  if (wide === null || typeof wide !== "object") {
    return narrowText === scalarText(wide);
  }
  const rule = narrow as Partial<RegexCondition> & { exists?: boolean };
  if ("exists" in wide) {
    const present = narrowText !== undefined || rule.exists !== false;
    return present === wide.exists;
  }
  if (narrowText !== undefined) return compileRegex(wide).test(narrowText);
  return (
    rule.regex === wide.regex &&
    (wide.ignoreCase === true || rule.ignoreCase !== true)
  );
}

function allGuaranteed(narrow: Conditions = {}, wide: Conditions = {}) {
  return Object.entries(wide).every(
    ([name, value]) =>
      Object.hasOwn(narrow, name) &&
      guarantees(narrow[name] as ConditionValue, value),
  );
}

function lowerCaseNames(headers: Conditions = {}): Conditions {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
}

function bodyGuaranteed(narrow: Matcher["body"], wide: Matcher["body"]) {
  if (wide === undefined) return true;
  if (narrow === undefined) return false;
  if ("fields" in wide) {
    return "fields" in narrow && allGuaranteed(narrow.fields, wide.fields);
  }
  return "regex" in narrow && guarantees(narrow, wide);
}

function queryGuaranteed(narrow: Matcher, wide: Matcher): boolean {
  if (!allGuaranteed(narrow.query, wide.query)) return false;
  if (!wide.exactQuery) return true;
  const allowed = wide.query ?? {};
  return (
    narrow.exactQuery === true &&
    Object.keys(narrow.query ?? {}).every((name) =>
      Object.hasOwn(allowed, name),
    )
  );
}

function stateGuaranteed(
  narrow: Matcher["state"] = {},
  wide: Matcher["state"] = {},
): boolean {
  return (["empty", "has", "missing"] as const).every(
    (name) => wide[name] === undefined || wide[name] === narrow[name],
  );
}

function alwaysMatchesWith(wide: Matcher, narrow: Matcher): boolean {
  return (
    queryGuaranteed(narrow, wide) &&
    allGuaranteed(
      lowerCaseNames(narrow.headers),
      lowerCaseNames(wide.headers),
    ) &&
    bodyGuaranteed(narrow.body, wide.body) &&
    stateGuaranteed(narrow.state, wide.state)
  );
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
    const wider = matchers
      .slice(0, index)
      .find((other) => isUsed(other) && alwaysMatchesWith(other, matcher));
    return wider ? [{ index, by: wider.id }] : [];
  });
}
