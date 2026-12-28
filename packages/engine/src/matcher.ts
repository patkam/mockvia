import {
  type Condition,
  type ConditionNode,
  type ConditionValue,
  compileRegex,
  conditionsIn,
  type FieldPath,
  type GroupMatch,
  isUsed,
  type Matcher,
  parseFieldPath,
  type RegexCondition,
  refusedBy,
  scalarText,
  secretHeaders,
  valuesAt,
} from "@mockvia/schema";
import { compileText, type RenderContext } from "./render.js";
import type { RequestView } from "./request.js";

export type MatchPart = "query" | "headers" | "body" | "state";

export interface Mismatch {
  part: MatchPart;
  name?: string;
  message: string;
}

export interface CheckedCondition {
  matched: boolean;
  part: MatchPart;
  name?: string;
  is?: ConditionValue;
  message?: string;
}

export interface CheckedGroup {
  matched: boolean;
  match: GroupMatch;
  conditions: CheckedNode[];
}

export type CheckedNode = CheckedCondition | CheckedGroup;

export interface Checked {
  matched: boolean;
  mismatches: Mismatch[];
  conditions: CheckedNode[];
}

export interface CompiledMatcher {
  id: string;
  when: Matcher["when"];
  response: string;
  check(context: RenderContext): Checked;
}

type Check = (context: RenderContext) => CheckedNode;
type Problem = (context: RenderContext) => string | undefined;
type ValueCheck = (values: readonly unknown[]) => string | undefined;

const longestShown = 80;

function show(text: string): string {
  return text.length > longestShown
    ? `"${text.slice(0, longestShown)}…"`
    : `"${text}"`;
}

function showAll(values: readonly unknown[]): string {
  return values
    .map((value) => show(scalarText(value) ?? JSON.stringify(value)))
    .join(", ");
}

function compileNot(
  refused: Exclude<ReturnType<typeof refusedBy>, undefined>,
  secret: boolean,
): ValueCheck {
  const accepts = compileCondition(refused);
  return (values) => {
    if (accepts(values) !== undefined) return undefined;
    if (secret) return "เป็นค่าที่ห้ามไว้";
    return refused !== null && typeof refused === "object"
      ? `ต้องไม่ตรงกับ regex ${refused.regex} แต่ได้ ${showAll(values)}`
      : `ต้องไม่เป็น ${show(scalarText(refused) as string)} แต่ได้ ${showAll(values)}`;
  };
}

function compileCondition(
  condition: ConditionValue,
  secret = false,
): ValueCheck {
  const refused = refusedBy(condition);
  if (refused !== undefined) return compileNot(refused, secret);
  const got = (values: readonly unknown[]) =>
    secret ? "ค่าที่ถูกปิดบัง" : showAll(values);
  if (condition !== null && typeof condition === "object") {
    if ("exists" in condition) {
      return condition.exists
        ? (values) => (values.length > 0 ? undefined : "ไม่มีใน request")
        : (values) =>
            values.length > 0
              ? `ต้องไม่มี แต่ request ส่ง ${got(values)}`
              : undefined;
    }
    const regex = compileRegex(condition as RegexCondition);
    return oneOf(
      (text) => regex.test(text),
      (values) =>
        `${got(values)} ไม่ตรงกับ regex ${(condition as RegexCondition).regex}`,
    );
  }
  const expected = scalarText(condition) as string;
  return oneOf(
    (text) => text === expected,
    (values) =>
      secret ? "ค่าไม่ตรง" : `ต้องเป็น ${show(expected)} แต่ได้ ${got(values)}`,
  );
}

function oneOf(
  matches: (text: string) => boolean,
  explain: (values: readonly unknown[]) => string,
): ValueCheck {
  return (values) => {
    if (values.length === 0) return "ไม่มีใน request";
    const found = values.some((value) => {
      const text = scalarText(value);
      return text !== undefined && matches(text);
    });
    return found ? undefined : explain(values);
  };
}

const tooLarge = "body ใหญ่เกินที่นำมาเทียบได้ เพิ่ม matchBodyBytes ใน mockvia.yaml ได้";
const notFields = "body ไม่ใช่ JSON หรือ form";

function fieldsProblem({ body }: RequestView): string | undefined {
  if (body.kind === "too-large") return tooLarge;
  return body.kind === "text" ? notFields : undefined;
}

function fieldValues({ body }: RequestView, path: FieldPath): unknown[] {
  if (!("value" in body)) return [];
  const values = valuesAt(body.value, path);
  return body.kind === "form" ? values.flat() : values;
}

function valueCheck({
  part,
  name,
  value,
}: Condition & { type: "value" }): Check {
  const key = name.toLowerCase();
  const secret = part === "headers" && secretHeaders.has(key);
  const check = compileCondition(value, secret);
  const shown = { part, name, ...(!secret && { is: value }) };
  if (part === "body") {
    const path = parseFieldPath(name);
    return answer(
      shown,
      ({ request }) =>
        fieldsProblem(request) ?? check(fieldValues(request, path)),
    );
  }
  if (part === "query") {
    return answer(shown, ({ request }) => check(request.query.get(name) ?? []));
  }
  return answer(shown, ({ request }) => {
    const sent = request.headers.get(key);
    return check(sent === undefined ? [] : [sent]);
  });
}

function textCheck({ value }: Condition & { type: "text" }): Check {
  const check = compileCondition(value);
  return answer({ part: "body", is: value }, ({ request: { body } }) => {
    if (body.kind === "too-large") return tooLarge;
    return check(["text" in body ? body.text : ""]);
  });
}

function stateCheck(condition: Condition & { type: "empty" | "key" }): Problem {
  if (condition.type === "empty") {
    const { empty } = condition;
    return ({ store }) => {
      if ((store?.count === 0) === empty) return undefined;
      return empty
        ? `store มี ${store?.count} รายการ แต่ต้องว่าง`
        : "store ว่าง แต่ต้องมีรายการ";
    };
  }
  const { has } = condition;
  const render = compileText(condition.key);
  return (context) => {
    const key = render(context);
    if ((context.store?.has(key) ?? false) === has) return undefined;
    return has
      ? `ไม่มีรายการ ${show(key)} ใน store`
      : `มีรายการ ${show(key)} ใน store แล้ว`;
  };
}

function answer(
  shown: Omit<CheckedCondition, "matched" | "message">,
  problem: Problem,
): Check {
  return (context) => {
    const message = problem(context);
    return message === undefined
      ? { matched: true, ...shown }
      : { matched: false, ...shown, message };
  };
}

function compileNode(node: ConditionNode): Check {
  switch (node.type) {
    case "value":
      return valueCheck(node);
    case "text":
      return textCheck(node);
    case "only": {
      const { names } = node;
      return answer({ part: "query" }, ({ request }) => {
        const extra = [...request.query.keys()].filter(
          (name) => !names.includes(name),
        );
        return extra.length > 0 ? `มี param อื่น: ${extra.join(", ")}` : undefined;
      });
    }
    case "empty":
    case "key":
      return answer({ part: "state" }, stateCheck(node));
    case "group": {
      const { match } = node;
      const checks = node.conditions.map(compileNode);
      return (context) => {
        const conditions = checks.map((check) => check(context));
        const matched =
          match === "all"
            ? conditions.every((condition) => condition.matched)
            : conditions.some((condition) => condition.matched);
        return { matched, match, conditions };
      };
    }
  }
}

function mismatchesIn(nodes: readonly CheckedNode[]): Mismatch[] {
  return nodes.flatMap((node) => {
    if (node.matched) return [];
    if ("conditions" in node) return mismatchesIn(node.conditions);
    const { part, name, message = "" } = node;
    const isWhole = message === tooLarge || message === notFields;
    return name === undefined || isWhole
      ? { part, message }
      : { part, name, message };
  });
}

function withoutRepeats(mismatches: readonly Mismatch[]): Mismatch[] {
  const known = new Map(
    mismatches.map((mismatch) => [JSON.stringify(mismatch), mismatch]),
  );
  return [...known.values()];
}

export function compileMatchers(
  matchers: readonly Matcher[],
): CompiledMatcher[] {
  return matchers.filter(isUsed).map((matcher) => {
    const checks = conditionsIn(matcher).map(compileNode);
    return {
      id: matcher.id,
      when: matcher.when,
      response: matcher.response as string,
      check(context) {
        const conditions = checks.map((check) => check(context));
        const mismatches = withoutRepeats(mismatchesIn(conditions));
        return { matched: mismatches.length === 0, mismatches, conditions };
      },
    };
  });
}
