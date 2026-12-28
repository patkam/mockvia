import { STATUS_CODES } from "node:http";
import { isDeepStrictEqual } from "node:util";
import {
  type ConditionValue,
  endpointId,
  fieldPathProblem,
  fieldsFromJson,
  freeId,
  type GraphqlSettings,
  graphqlBodyInQuery,
  graphqlName,
  hiddenValue,
  isPasswordName,
  isSecretName,
  type Matcher,
  type MockFile,
  type MockResponse,
  parseFieldPath,
  type ReadGraphql,
  readGraphql,
  slug,
  valuesAt,
} from "@mockvia/schema";
import { recordedResponse, type Secret } from "./recorded-response.js";
import type { Exchange } from "./recorder.js";

export interface RecordedMock {
  key: string;
  mock: MockFile;
  added: string[];
  paths: string[];
  isMerged: boolean;
  isNew: boolean;
  secrets: Secret[];
}

export interface MergeSuggestion {
  key: string;
  url: string;
  paths: string[];
}

export interface Proposal {
  mocks: RecordedMock[];
  suggestions: MergeSuggestion[];
}

export interface ProposalChoices {
  merge: readonly string[];
  keepSecrets: readonly string[];
  matchPasswords?: boolean;
}

type Json = NonNullable<MockResponse["body"]>;

type IsHidden = (name: string, value?: ConditionValue) => boolean;

interface Group {
  key: string;
  url: string;
  isMerged: boolean;
  existing?: MockFile;
  graphql?: GraphqlSettings;
  exchanges: Exchange[];
}

export type MatcherConditions = Pick<Matcher, "query" | "body">;

interface Conditions {
  query: Record<string, ConditionValue>;
  fields: Record<string, ConditionValue>;
  sent: Record<string, string>;
  body: unknown;
}

interface Variant {
  conditions: Conditions;
  exchanges: Exchange[];
}

const idLike =
  /^(\d+|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}|(?=.*\d)[\da-z_-]{16,}|[a-z]+[-_]\d+)$/i;
const isOk = ({ status }: Exchange) => status >= 200 && status < 300;

function jsonIn({ requestBody }: Pick<Exchange, "requestBody">): unknown {
  try {
    return JSON.parse(requestBody);
  } catch {
    return undefined;
  }
}

const keyOf = ({ method }: Exchange, url: string) => `${method} ${url}`;

function templateOf(path: string): string {
  return path
    .split("/")
    .map((segment) => (idLike.test(segment) ? ":id" : segment))
    .join("/");
}

function mergedUrl(paths: readonly string[]): string {
  const rows = paths.map((path) => path.split("/"));
  const [first = []] = rows;
  const isDifferent = first.map((segment, index) =>
    rows.some((row) => row[index] !== segment),
  );
  const last = isDifferent.lastIndexOf(true);
  let count = 1;
  return first
    .map((segment, index) => {
      if (!isDifferent[index]) return plainSegment(segment);
      if (index === last) return ":id";
      count += 1;
      return `:id${count}`;
    })
    .join("/");
}

export function plainSegment(segment: string): string {
  return segment.replace(/^:/, "%3A").replaceAll("*", "%2A");
}

const plainUrl = (path: string) => path.split("/").map(plainSegment).join("/");

function groupBy<Item>(
  items: readonly Item[],
  nameOf: (item: Item) => string,
): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const name = nameOf(item);
    const group = groups.get(name);
    if (group) group.push(item);
    else groups.set(name, [item]);
  }
  return groups;
}

const pathsOf = (exchanges: readonly Exchange[]) => [
  ...new Set(exchanges.map(({ path }) => path)),
];

function groupExchanges(
  exchanges: readonly Exchange[],
  mocks: readonly MockFile[],
  merge: readonly string[],
): { groups: Group[]; suggestions: MergeSuggestion[] } {
  const existingOf = ({ mock }: Exchange) =>
    mocks.find(({ id }) => id === mock);
  const operations = new Map(
    exchanges.flatMap((exchange) => {
      const graphql = operationOf(exchange);
      return graphql ? [[exchange, graphql] as const] : [];
    }),
  );
  const byTemplate = groupBy(
    exchanges.filter(
      (exchange) => !existingOf(exchange) && !operations.has(exchange),
    ),
    (exchange) => keyOf(exchange, templateOf(exchange.path)),
  );
  const mergeable = new Map(
    [...byTemplate]
      .map(([key, items]) => [key, pathsOf(items)] as const)
      .filter(([, paths]) => paths.length > 1),
  );
  const suggestions = [...mergeable]
    .filter(([key]) => !merge.includes(key))
    .map(([key, paths]) => ({ key, url: mergedUrl(paths), paths }));
  const groups = new Map<string, Group>();
  for (const exchange of exchanges) {
    const existing = existingOf(exchange);
    const graphql = operations.get(exchange);
    const template = keyOf(exchange, templateOf(exchange.path));
    const merged =
      !graphql && merge.includes(template)
        ? mergeable.get(template)
        : undefined;
    const group: Group = existing
      ? {
          key: `mock ${existing.id}`,
          url: typeof existing.url === "string" ? existing.url : "",
          isMerged: false,
          existing,
          ...(existing.graphql && { graphql: existing.graphql }),
          exchanges: [],
        }
      : merged
        ? {
            key: template,
            url: mergedUrl(merged),
            isMerged: true,
            exchanges: [],
          }
        : graphql
          ? {
              key: `path ${exchange.path} ${graphqlName(graphql)}`,
              url: plainUrl(exchange.path),
              isMerged: false,
              graphql,
              exchanges: [],
            }
          : {
              key: `path ${keyOf(exchange, exchange.path)}`,
              url: plainUrl(exchange.path),
              isMerged: false,
              exchanges: [],
            };
    const known = groups.get(group.key) ?? group;
    known.exchanges.push(exchange);
    groups.set(group.key, known);
  }
  return { groups: [...groups.values()], suggestions };
}

function readOperation(exchange: Exchange): ReadGraphql | undefined {
  if (exchange.method === "POST") return readGraphql(jsonIn(exchange));
  if (exchange.method !== "GET") return undefined;
  const values = new URLSearchParams(exchange.search);
  return readGraphql(
    graphqlBodyInQuery((name) => values.get(name) ?? undefined),
  );
}

function operationOf(exchange: Exchange): GraphqlSettings | undefined {
  const { type, name, fields } = readOperation(exchange)?.operation ?? {};
  if (type === "subscription") return undefined;
  const known = type && { type };
  if (name !== undefined) return { ...known, operation: name };
  const [field] = fields ?? [];
  return field === undefined ? undefined : { ...known, field };
}

function firstValues(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of new URLSearchParams(text)) {
    if (name !== "" && !Object.hasOwn(values, name)) values[name] = value;
  }
  return values;
}

function readRequestBody({ requestType, requestBody }: Exchange): unknown {
  if (/x-www-form-urlencoded/i.test(requestType)) {
    return firstValues(requestBody);
  }
  return jsonIn({ requestBody });
}

const hiddenNames = (hide: boolean): IsHidden =>
  hide ? isSecretName : () => false;

const maskedValues: readonly unknown[] = [hiddenValue, "••••"];
const isPlainSecret: IsHidden = (name, value) =>
  maskedValues.includes(value) || (isSecretName(name) && !isPasswordName(name));

function withoutSecrets(
  values: Record<string, ConditionValue>,
  isHidden: IsHidden,
): Record<string, ConditionValue> {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([name, value]) =>
        !name.split(/[.[\]]+/).some((part) => isHidden(part, value)),
    ),
  );
}

function conditionsOf(
  exchange: Exchange,
  isHidden: IsHidden,
  isGraphql: boolean,
): Conditions {
  const body = isGraphql
    ? { variables: readOperation(exchange)?.call.variables ?? {} }
    : readRequestBody(exchange);
  const fields =
    body !== null && typeof body === "object"
      ? fieldsFromJson(body).fields
      : {};
  const usable = Object.fromEntries(
    Object.entries(fields).filter(([name]) => !fieldPathProblem(name)),
  );
  const sent = isGraphql ? {} : firstValues(exchange.search);
  return {
    query: withoutSecrets(sent, isHidden),
    fields: withoutSecrets(usable, isHidden),
    sent,
    body,
  };
}

function variantsOf(
  exchanges: readonly Exchange[],
  isHidden: IsHidden,
  isGraphql = false,
): Variant[] {
  const variants = new Map<string, Variant>();
  for (const exchange of exchanges) {
    const conditions = conditionsOf(exchange, isHidden, isGraphql);
    const { query, fields } = conditions;
    const key = JSON.stringify(
      [query, fields].map((values) => Object.entries(values).sort()),
    );
    const variant = variants.get(key) ?? { conditions, exchanges: [] };
    variant.exchanges.push(exchange);
    variants.set(key, variant);
  }
  return [...variants.values()];
}

function namesOf(
  all: readonly Record<string, ConditionValue>[],
  onlyDifferent: boolean,
): string[] {
  const names = [...new Set(all.flatMap((values) => Object.keys(values)))];
  return onlyDifferent
    ? names.filter((name) =>
        all.some((values) => !isDeepStrictEqual(values[name], all[0]?.[name])),
      )
    : names;
}

function pick(
  names: readonly string[],
  values: Record<string, ConditionValue>,
  isAbsent: (name: string) => boolean,
): Record<string, ConditionValue> {
  return Object.fromEntries(
    names.flatMap((name): [string, ConditionValue][] => {
      const value = values[name];
      if (value !== undefined) return [[name, value]];
      return isAbsent(name) ? [[name, { exists: false }]] : [];
    }),
  );
}

function matcherConditions(
  variants: readonly Variant[],
  onlyDifferent: boolean,
): MatcherConditions[] {
  const all = variants.map(({ conditions }) => conditions);
  const queryNames = namesOf(
    all.map(({ query }) => query),
    onlyDifferent,
  );
  const fieldNames = namesOf(
    all.map(({ fields }) => fields),
    onlyDifferent,
  );
  return all.map(({ query, fields, sent, body }) => {
    const wantedQuery = pick(
      queryNames,
      query,
      (name) => !Object.hasOwn(sent, name),
    );
    const wantedFields = pick(
      fieldNames,
      fields,
      (name) => valuesAt(body, parseFieldPath(name)).length === 0,
    );
    return {
      ...(Object.keys(wantedQuery).length > 0 && { query: wantedQuery }),
      ...(Object.keys(wantedFields).length > 0 && {
        body: { fields: wantedFields },
      }),
    };
  });
}

export function distinguish(
  exchanges: readonly Exchange[],
  hide: boolean,
): { conditions: MatcherConditions; exchanges: Exchange[] }[] {
  const variants = variantsOf(exchanges, hiddenNames(hide));
  const conditions = matcherConditions(variants, true);
  return variants.map(({ exchanges: same }, index) => ({
    conditions: conditions[index] as MatcherConditions,
    exchanges: same,
  }));
}

function plainVariables(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plainVariables);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => !isSecretName(name))
      .map(([name, item]) => [name, plainVariables(item)]),
  );
}

function sampleQuery(
  exchange: Exchange,
  hide: boolean,
): Pick<MockFile, "check"> | undefined {
  const { query, variables = {} } = readOperation(exchange)?.call ?? {};
  if (query === undefined) return undefined;
  const written = [...query.matchAll(/(\w+)\s*:\s*"/g)];
  if (hide && written.some(([, name = ""]) => isSecretName(name))) {
    return undefined;
  }
  const kept = hide ? plainVariables(variables) : variables;
  const isEmpty = Object.keys(variables).length === 0;
  const body = { query, ...(!isEmpty && { variables: kept }) };
  return { check: { body: body as Json } };
}

function sampleUrl({ path, search }: Exchange, hide: boolean): string {
  const kept = [...new URLSearchParams(search)].filter(
    ([name]) => !hide || !isSecretName(name),
  );
  const query = new URLSearchParams(kept).toString();
  return query === "" ? path : `${path}?${query}`;
}

export function responseId(status: number, taken: readonly string[]): string {
  return freeId(slug(STATUS_CODES[status] ?? `status-${status}`), taken);
}

function isMixed({ exchanges }: Variant): boolean {
  return exchanges.some(
    ({ status, body }) =>
      status !== exchanges[0]?.status || body !== exchanges[0]?.body,
  );
}

function variantsWithPasswords(
  exchanges: readonly Exchange[],
  isGraphql: boolean,
): Variant[] {
  const variants = variantsOf(
    exchanges,
    (name, value) => isPlainSecret(name, value) || isPasswordName(name),
    isGraphql,
  );
  return variants.some(isMixed)
    ? variantsOf(exchanges, isPlainSecret, isGraphql)
    : variants;
}

function buildMock(
  group: Group,
  takenIds: readonly string[],
  { hide, matchPasswords }: { hide: boolean; matchPasswords: boolean },
): RecordedMock {
  const { key, url, isMerged, existing, graphql, exchanges } = group;
  const isGraphql = graphql !== undefined;
  const [{ method } = { method: "GET" as const }] = exchanges;
  const responses: Record<string, MockResponse> = { ...existing?.responses };
  const added: string[] = [];
  const secrets = new Map<string, Secret>();

  const addResponse = (exchange: Exchange): string => {
    const recorded = recordedResponse(exchange, { url, hide });
    for (const secret of recorded.secrets) secrets.set(secret.place, secret);
    const known = Object.keys(responses).find((id) =>
      isDeepStrictEqual(responses[id], recorded.response),
    );
    if (known !== undefined) return known;
    const id = responseId(exchange.status, Object.keys(responses));
    responses[id] = recorded.response;
    added.push(id);
    return id;
  };

  const variants =
    hide && matchPasswords
      ? variantsWithPasswords(exchanges, isGraphql)
      : variantsOf(exchanges, hiddenNames(hide), isGraphql);
  const wired = variants.map((variant) => {
    const byStatus = new Map(
      variant.exchanges.map((exchange) => [exchange.status, exchange]),
    );
    const latest = [...byStatus.values()];
    const best =
      variant.exchanges.findLast(isOk) ??
      (variant.exchanges.at(-1) as Exchange);
    const response = addResponse(best);
    for (const exchange of latest) if (exchange !== best) addResponse(exchange);
    return { response, best, isOk: isOk(best) };
  });

  const matchers: Matcher[] = [...(existing?.matchers ?? [])];
  const isSame = wired.every(({ response }) => response === wired[0]?.response);
  const first = wired.find((item) => item.isOk) ?? wired[0];
  const sample = first && !isGraphql ? sampleUrl(first.best, hide) : url;
  let fallback = existing ? existing.default : first?.response;
  if (existing || !isSame) {
    const conditions = matcherConditions(variants, !existing);
    for (const [index, wanted] of conditions.entries()) {
      const response = wired[index]?.response as string;
      if (Object.keys(wanted).length === 0) {
        fallback ??= response;
        continue;
      }
      const ids = matchers.map(({ id }) => id);
      const id = freeId(`matcher-${ids.length + 1}`, ids);
      matchers.push({ id, ...wanted, response });
    }
  }

  const endpoint = graphql
    ? { method: "POST" as const, url, graphql }
    : { method, url };
  const mock: MockFile = {
    ...(existing ?? {
      id: freeId(endpointId(endpoint), takenIds),
      ...endpoint,
    }),
    ...(fallback !== undefined && { default: fallback }),
    responses,
    ...(matchers.length > 0 && { matchers }),
    ...(!existing && sample !== url && { check: { url: sample } }),
    ...(!existing && isGraphql && first && sampleQuery(first.best, hide)),
  };
  return {
    key,
    mock,
    added,
    paths: pathsOf(exchanges),
    isMerged,
    isNew: !existing,
    secrets: [...secrets.values()],
  };
}

export function proposeMocks(
  exchanges: readonly Exchange[],
  mocks: readonly MockFile[],
  { merge, keepSecrets, matchPasswords = false }: ProposalChoices,
): Proposal & { exchangesOf: ReadonlyMap<string, Exchange[]> } {
  const { groups, suggestions } = groupExchanges(exchanges, mocks, merge);
  const takenIds = mocks.map(({ id }) => id);
  const recorded = groups.map((group) => {
    const built = buildMock(group, takenIds, {
      hide: !keepSecrets.includes(group.key),
      matchPasswords,
    });
    takenIds.push(built.mock.id);
    return built;
  });
  return {
    mocks: recorded,
    suggestions,
    exchangesOf: new Map(groups.map(({ key, exchanges: used }) => [key, used])),
  };
}
