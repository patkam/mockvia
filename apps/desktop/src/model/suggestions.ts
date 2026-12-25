import type { StoreInfo } from "@mockvia/protocol";
import type { MockDraft } from "./draft.js";
import { isNamed, type Row } from "./rows.js";

const plainName = /^[^\s{}|]+$/;

export function templateNamesOf(
  { url, isRegex, matchers }: MockDraft,
  stores: readonly StoreInfo[],
): string[] {
  const names = (prefix: string, rows: readonly Row[]) =>
    rows
      .filter((row) => isNamed(row) && plainName.test(row.name))
      .filter(({ name }) => !name.includes("[*]"))
      .map(({ name }) => `${prefix}.${name}`);
  const params = isRegex
    ? [...url.matchAll(/\(\?P?<(\w+)>/g)].map(([, name]) => name)
    : [...url.matchAll(/:([\w-]+)/g)].map(([, name]) => name);
  return [
    ...new Set([
      ...params.map((name) => `params.${name}`),
      "body",
      ...names(
        "body",
        matchers.flatMap(({ fields }) => fields),
      ),
      ...names(
        "query",
        matchers.flatMap(({ query }) => query),
      ),
      ...names(
        "headers",
        matchers.flatMap(({ headers }) => headers),
      ),
      ...stores.flatMap(({ name }) => [`state.${name}`, `state.${name}.count`]),
      ...stores.flatMap(({ name }) =>
        params.map((param) => `state.${name}[params.${param}]`),
      ),
      "now",
      "uuid",
    ]),
  ];
}
