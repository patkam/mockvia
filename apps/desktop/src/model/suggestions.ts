import type { StoreInfo } from "@mockvia/protocol";
import {
  defaultFakeNumbers,
  type FakeLocale,
  fakeKinds,
} from "@mockvia/schema";
import type { MockDraft } from "./draft.js";
import fakeExamples from "./fake-examples.json" with { type: "json" };
import { variablePath } from "./graphql.js";
import { type ConditionSource, conditionsWithin } from "./groups.js";
import { isNamed, type Row } from "./rows.js";

const plainName = /^[^\s{}|]+$/;

export function templateNamesOf(
  { url, isRegex, graphql, matchers }: MockDraft,
  stores: readonly StoreInfo[],
): string[] {
  const names = (prefix: string, rows: readonly Row[]) =>
    rows
      .filter((row) => isNamed(row) && plainName.test(row.name))
      .filter(({ name }) => !name.includes("[*]"))
      .map(({ name }) => `${prefix}.${name}`);
  const grouped = (source: ConditionSource) =>
    conditionsWithin(matchers.flatMap(({ groups }) => groups))
      .filter((item) => item.source === source)
      .map(({ row }) => row);
  const params = isRegex
    ? [...url.matchAll(/\(\?P?<(\w+)>/g)].map(([, name]) => name)
    : [...url.matchAll(/:([\w-]+)/g)].map(([, name]) => name);
  return [
    ...new Set([
      ...params.map((name) => `params.${name}`),
      "body",
      ...names(
        "body",
        [...matchers.flatMap(({ fields }) => fields), ...grouped("body")].map(
          (row) =>
            graphql && isNamed(row)
              ? { ...row, name: variablePath(row.name) }
              : row,
        ),
      ),
      ...names("query", [
        ...matchers.flatMap(({ query }) => query),
        ...grouped("query"),
      ]),
      ...names("headers", [
        ...matchers.flatMap(({ headers }) => headers),
        ...grouped("header"),
      ]),
      ...stores.flatMap(({ name }) => [`state.${name}`, `state.${name}.count`]),
      ...stores.flatMap(({ name }) =>
        params.map((param) => `state.${name}[params.${param}]`),
      ),
      "now",
      "uuid",
    ]),
  ];
}

export interface Suggestion {
  label: string;
  detail?: string;
}

export function suggestionsWith(
  names: readonly string[],
  locale: FakeLocale,
): Suggestion[] {
  const { least, most } = defaultFakeNumbers;
  return [
    ...names.map((label) => ({ label })),
    ...fakeKinds.map((kind) => ({
      label: `fake.${kind}${kind === "number" ? ` ${least} ${most}` : ""}`,
      detail: fakeExamples[locale][kind],
    })),
  ];
}
