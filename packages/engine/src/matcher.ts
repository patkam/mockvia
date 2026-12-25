import {
  type ConditionValue,
  compileRegex,
  type FieldPath,
  isUsed,
  type Matcher,
  parseFieldPath,
  scalarText,
} from "@mockvia/schema";
import { compileText, type RenderContext } from "./render.js";
import type { RequestView } from "./request.js";
import { valuesAt } from "./values-at.js";

export type MatchPart = "query" | "headers" | "body" | "state";

export interface Mismatch {
  part: MatchPart;
  name?: string;
  message: string;
}

export interface CompiledMatcher {
  id: string;
  response: string;
  mismatches(context: RenderContext): Mismatch[];
}

type Check = (context: RenderContext) => Mismatch | undefined;
type ValueCheck = (values: readonly unknown[]) => string | undefined;

export const secretHeaders: ReadonlySet<string> = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
]);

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

function compileCondition(
  condition: ConditionValue,
  secret = false,
): ValueCheck {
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
    const regex = compileRegex(condition);
    return oneOf(
      (text) => regex.test(text),
      (values) => `${got(values)} ไม่ตรงกับ regex ${condition.regex}`,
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

function queryChecks({ query = {}, exactQuery }: Matcher): Check[] {
  const checks = Object.entries(query).map(([name, condition]): Check => {
    const check = compileCondition(condition);
    return ({ request }) => {
      const message = check(request.query.get(name) ?? []);
      return message ? { part: "query", name, message } : undefined;
    };
  });
  if (!exactQuery) return checks;
  return [
    ...checks,
    ({ request }) => {
      const extra = [...request.query.keys()].filter(
        (name) => !Object.hasOwn(query, name),
      );
      return extra.length > 0
        ? { part: "query", message: `มี param อื่น: ${extra.join(", ")}` }
        : undefined;
    },
  ];
}

function headerChecks({ headers = {} }: Matcher): Check[] {
  return Object.entries(headers).map(([name, condition]) => {
    const key = name.toLowerCase();
    const check = compileCondition(condition, secretHeaders.has(key));
    return ({ request }) => {
      const value = request.headers.get(key);
      const message = check(value === undefined ? [] : [value]);
      return message ? { part: "headers", name, message } : undefined;
    };
  });
}

const tooLarge = "body ใหญ่เกินที่นำมาเทียบได้ เพิ่ม matchBodyBytes ใน mockvia.yaml ได้";

function fieldValues({ body }: RequestView, path: FieldPath): unknown[] {
  if (!("value" in body)) return [];
  const values = valuesAt(body.value, path);
  return body.kind === "form" ? values.flat() : values;
}

function bodyChecks({ body: condition }: Matcher): Check[] {
  if (!condition) return [];
  if ("regex" in condition) {
    const regex = compileRegex(condition);
    return [
      ({ request: { body } }) => {
        if (body.kind === "too-large") {
          return { part: "body", message: tooLarge };
        }
        const text = "text" in body ? body.text : "";
        return regex.test(text)
          ? undefined
          : {
              part: "body",
              message: `${show(text)} ไม่ตรงกับ regex ${condition.regex}`,
            };
      },
    ];
  }
  const problem: Check = ({ request: { body } }) => {
    if (body.kind === "too-large") return { part: "body", message: tooLarge };
    return body.kind === "text"
      ? { part: "body", message: "body ไม่ใช่ JSON หรือ form" }
      : undefined;
  };
  const checks = Object.entries(condition.fields).map(
    ([name, value]): Check => {
      const path = parseFieldPath(name);
      const check = compileCondition(value);
      return (context) => {
        if (problem(context)) return undefined;
        const message = check(fieldValues(context.request, path));
        return message ? { part: "body", name, message } : undefined;
      };
    },
  );
  return [problem, ...checks];
}

function stateChecks({ state }: Matcher): Check[] {
  if (!state) return [];
  const checks: Check[] = [];
  const { empty, has, missing } = state;
  if (empty !== undefined) {
    checks.push(({ store }) =>
      (store?.count === 0) === empty
        ? undefined
        : {
            part: "state",
            message: empty
              ? `store มี ${store?.count} รายการ แต่ต้องว่าง`
              : "store ว่าง แต่ต้องมีรายการ",
          },
    );
  }
  for (const [template, wanted] of [
    [has, true],
    [missing, false],
  ] as const) {
    if (template === undefined) continue;
    const render = compileText(template);
    checks.push((context) => {
      const key = render(context);
      return (context.store?.has(key) ?? false) === wanted
        ? undefined
        : {
            part: "state",
            message: wanted
              ? `ไม่มีรายการ ${show(key)} ใน store`
              : `มีรายการ ${show(key)} ใน store แล้ว`,
          };
    });
  }
  return checks;
}

export function compileMatchers(
  matchers: readonly Matcher[],
): CompiledMatcher[] {
  return matchers.filter(isUsed).map((matcher) => {
    const checks = [
      ...queryChecks(matcher),
      ...headerChecks(matcher),
      ...bodyChecks(matcher),
      ...stateChecks(matcher),
    ];
    return {
      id: matcher.id,
      response: matcher.response as string,
      mismatches: (context) => checks.flatMap((check) => check(context) ?? []),
    };
  });
}
