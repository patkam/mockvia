import {
  type ConditionNode,
  type ConditionValue,
  conditionsIn,
  type FakeLocale,
  type Fault,
  fieldsFromJson,
  jsonFromFields,
  type Matcher,
  type Method,
  type MockFile,
  type MockResponse,
  type StateAction,
  type StateCondition,
  withVersion,
} from "@mockvia/schema";
import {
  type GraphqlDraft,
  graphqlDraft,
  graphqlFile,
  shownMatcher,
  writtenMatcher,
} from "./graphql.js";
import { type GroupDraft, groupDraft, groupFile } from "./groups.js";
import { readJson, writeJson } from "./json-text.js";
import {
  endsConnection,
  type MessageDraft,
  type MessageProblem,
  messageDraft,
  messageFile,
  messageProblems,
} from "./messages.js";
import { isDelay, isOrder, isStatus, numberOf } from "./numbers.js";
import {
  conditionsOf,
  type HeaderValues,
  headerRowsOf,
  headersOf,
  isNamed,
  newKey,
  newRow,
  notesOf,
  type Row,
  regexOf,
  rowsOf,
} from "./rows.js";

export type ActionKind = "none" | "add" | "update" | "remove" | "clear";
export type BodyMode = "none" | "json" | "fields" | "form" | "regex";
export type BodyType = "none" | "json" | "text";
export type Emptiness = "any" | "empty" | "filled";

export interface ResponseDraft {
  key: number;
  id: string;
  label: NonNullable<MockResponse["label"]>;
  resource: string;
  status: string;
  headers: Row[];
  bodyType: BodyType;
  body: string;
  messages: MessageDraft[];
  delayMs: string;
  fault: Fault | "none";
  fakeLocale: FakeLocale | "project";
  action: ActionKind;
  actionKey: string;
  actionValue: string;
}

export interface MatcherDraft {
  key: number;
  id: string;
  when: Matcher["when"];
  query: Row[];
  exactQuery: boolean;
  headers: Row[];
  bodyMode: BodyMode;
  fields: Row[];
  json: string;
  regex: { value: string; ignoreCase: boolean };
  groups: GroupDraft[];
  state: { empty: Emptiness; has: string; missing: string };
  check: Matcher["check"];
  response: number | undefined;
}

export interface MockDraft {
  base: MockFile | undefined;
  id: string;
  autoId: boolean;
  method: Method;
  graphql: GraphqlDraft | undefined;
  websocket: { connect: number | undefined } | undefined;
  isRegex: boolean;
  url: string;
  ignoreCase: boolean;
  order: string;
  store: string;
  check: MockFile["check"];
  fallback: number | undefined;
  responses: ResponseDraft[];
  matchers: MatcherDraft[];
}

const wholeSlot = /^\{\{[^{}]*\}\}$/;
const jsonType = /^application\/(?:[\w.+-]+\+)?json\b/i;
const formType = /application\/x-www-form-urlencoded|multipart\/form-data/i;

const isHeader = (row: Row, name: string) =>
  row.on && row.name.trim().toLowerCase() === name;

const formHeader = () =>
  newRow({
    name: "Content-Type",
    value: "application/x-www-form-urlencoded.*",
    kind: "regex",
    ignoreCase: true,
  });

export const isJsonHeader = (row: Row) =>
  isHeader(row, "content-type") && jsonType.test(row.value);

const omitUndefined = <Value extends object>(value: Value) =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as {
    [Key in keyof Value]: Exclude<Value[Key], undefined>;
  };

function filled<Value extends object>(value: Value): Value | undefined {
  return Object.keys(value).length > 0 ? value : undefined;
}

function filledParts<Value extends object>(value: Value) {
  return filled(omitUndefined(value));
}

const slotText = (value: string) =>
  wholeSlot.test(value) ? value : JSON.stringify(value);

function bodyDraft(
  body: MockResponse["body"],
  headers: readonly Row[],
): Pick<ResponseDraft, "bodyType" | "body"> {
  if (body === undefined) return { bodyType: "none", body: "" };
  if (typeof body !== "string") {
    return { bodyType: "json", body: writeJson(body) };
  }
  if (wholeSlot.test(body)) return { bodyType: "json", body };
  const read = readJson(body);
  const asJson =
    headers.some(isJsonHeader) &&
    read.ok &&
    (read.lossy || typeof read.value === "string");
  return { bodyType: asJson ? "json" : "text", body };
}

function actionDraft(
  action: StateAction = {},
): Pick<ResponseDraft, "action" | "actionKey" | "actionValue"> {
  const { add, update, remove } = action;
  const jsonOf = (value: unknown) =>
    typeof value === "string" ? slotText(value) : writeJson(value);
  if (add !== undefined) {
    return { action: "add", actionKey: "", actionValue: jsonOf(add) };
  }
  if (update) {
    const { key, value } = update;
    const actionValue = value === undefined ? "" : jsonOf(value);
    return { action: "update", actionKey: key, actionValue };
  }
  if (remove !== undefined) {
    return { action: "remove", actionKey: remove, actionValue: "" };
  }
  return {
    action: action.clear ? "clear" : "none",
    actionKey: "",
    actionValue: "",
  };
}

export function responseDraft(id: string, file: MockResponse): ResponseDraft {
  const headers = headerRowsOf(
    file.headers,
    file.off?.headers,
    file.notes?.headers,
  );
  return {
    key: newKey(),
    id,
    label: file.label ?? {},
    resource: file.resource ?? "",
    status: file.status === undefined ? "" : String(file.status),
    headers,
    ...bodyDraft(file.body, headers),
    messages: (file.messages ?? []).map(messageDraft),
    delayMs: file.delayMs === undefined ? "" : String(file.delayMs),
    fault: file.fault ?? "none",
    fakeLocale: file.fake?.locale ?? "project",
    ...actionDraft(file.state),
  };
}

export function jsonOfFields(fields: readonly Row[]) {
  const { json, left } = jsonFromFields(conditionsOf(fields));
  return { text: writeJson(json), left };
}

export function matcherDraft(
  file: Matcher,
  responses: readonly ResponseDraft[] = [],
): MatcherDraft {
  const { body, off = {}, notes = {}, state = {} } = file;
  const on = body && "fields" in body ? body.fields : undefined;
  const regex = body && "regex" in body ? body : undefined;
  const headers = rowsOf(file.headers, off.headers, notes.headers);
  const fields = rowsOf(on, off.fields, notes.fields);
  const { text, left } = jsonOfFields(fields);
  const isForm = headers.some(
    (row) => isHeader(row, "content-type") && formType.test(row.value),
  );
  const fieldsMode = isForm ? "form" : left.length > 0 ? "fields" : "json";
  return {
    key: newKey(),
    id: file.id,
    when: file.when,
    query: rowsOf(file.query, off.query, notes.query),
    exactQuery: file.exactQuery ?? false,
    headers,
    bodyMode: regex ? "regex" : fields.length > 0 ? fieldsMode : "none",
    fields,
    json: text,
    regex: {
      value: regex?.regex ?? "",
      ignoreCase: regex?.ignoreCase ?? false,
    },
    groups: (file.groups ?? []).map(groupDraft),
    state: {
      empty:
        state.empty === undefined ? "any" : state.empty ? "empty" : "filled",
      has: state.has ?? "",
      missing: state.missing ?? "",
    },
    check: file.check,
    response: responses.find(({ id }) => id === file.response)?.key,
  };
}

export function mockDraft(file: MockFile): MockDraft {
  const { url, graphql, websocket } = file;
  const responses = Object.entries(file.responses).map(([id, response]) =>
    responseDraft(id, response),
  );
  const isRegex = typeof url !== "string";
  const keyOf = (wanted: string | undefined) =>
    responses.find(({ id }) => id === wanted)?.key;
  return {
    base: file,
    id: file.id,
    autoId: false,
    method: file.method,
    graphql: graphql && graphqlDraft(graphql),
    websocket: websocket && { connect: keyOf(websocket.connect) },
    isRegex,
    url: isRegex ? url.regex : url,
    ignoreCase: isRegex && url.ignoreCase === true,
    order: file.order === undefined ? "" : String(file.order),
    store: file.state ?? "",
    check: file.check,
    fallback: keyOf(file.default),
    responses,
    matchers: (file.matchers ?? []).map((matcher) =>
      matcherDraft(graphql ? shownMatcher(matcher) : matcher, responses),
    ),
  };
}

function bodyFile({
  bodyType,
  body,
  headers,
}: ResponseDraft): Pick<MockResponse, "body" | "headers"> {
  const written = headersOf(headers);
  const kept = () => omitUndefined({ headers: filled(written) });
  if (bodyType === "none") return kept();
  if (bodyType === "text") return { ...kept(), body };
  const read = readJson(body);
  if (!read.ok) return { ...kept(), body };
  const isText = typeof read.value === "string";
  if (!read.lossy && (!isText || wholeSlot.test(read.value as string))) {
    return { ...kept(), body: read.value as MockResponse["body"] };
  }
  const typed: HeaderValues = headers.some(isJsonHeader)
    ? written
    : { ...written, "Content-Type": "application/json" };
  return { headers: typed, body };
}

function valueFile(text: string) {
  const read = readJson(text);
  return (read.ok ? read.value : text) as NonNullable<StateAction["add"]>;
}

function actionFile(draft: ResponseDraft): StateAction | undefined {
  const { action, actionKey, actionValue } = draft;
  switch (action) {
    case "none":
      return undefined;
    case "clear":
      return { clear: true };
    case "remove":
      return { remove: actionKey };
    case "add":
      return { add: valueFile(actionValue) };
    case "update":
      return {
        update:
          actionValue.trim() === ""
            ? { key: actionKey }
            : { key: actionKey, value: valueFile(actionValue) },
      };
  }
}

export function responseFile(draft: ResponseDraft): MockResponse {
  const { label, resource, status, headers, delayMs, fault, fakeLocale } =
    draft;
  const messages = draft.messages.map(messageFile);
  return omitUndefined({
    label: filled(label),
    resource: resource || undefined,
    status: numberOf(status),
    ...bodyFile(draft),
    messages: messages.length > 0 ? messages : undefined,
    off: filledParts({ headers: filled(headersOf(headers, false)) }),
    notes: filledParts({ headers: filled(notesOf(headers)) }),
    state: actionFile(draft),
    fake: fakeLocale === "project" ? undefined : { locale: fakeLocale },
    delayMs: numberOf(delayMs),
    fault: fault === "none" ? undefined : fault,
  });
}

function matcherBody({
  bodyMode,
  fields,
  regex,
}: MatcherDraft): Matcher["body"] {
  if (bodyMode === "none") return undefined;
  if (bodyMode === "regex") return regexOf(regex);
  const on = filled(conditionsOf(fields));
  return on && { fields: on };
}

function stateFile({ state }: MatcherDraft): StateCondition | undefined {
  return filledParts({
    empty: state.empty === "any" ? undefined : state.empty === "empty",
    has: state.has.trim() || undefined,
    missing: state.missing.trim() || undefined,
  });
}

export function matcherFile(
  draft: MatcherDraft,
  responses: readonly ResponseDraft[],
): Matcher {
  const { id, query, exactQuery, headers, fields } = draft;
  const keepsFields = !["none", "regex"].includes(draft.bodyMode);
  const conditions = (rows: readonly Row[], on = true) =>
    filled(conditionsOf(rows, on));
  return omitUndefined({
    id,
    when: draft.when,
    query: conditions(query),
    exactQuery: exactQuery || undefined,
    headers: conditions(headers),
    body: matcherBody(draft),
    groups: filled(draft.groups.flatMap(groupFile)),
    state: stateFile(draft),
    response: responses.find(({ key }) => key === draft.response)?.id,
    off: filledParts({
      query: conditions(query, false),
      headers: conditions(headers, false),
      fields: keepsFields ? conditions(fields, false) : undefined,
    }),
    notes: filledParts({
      query: filled(notesOf(query)),
      headers: filled(notesOf(headers)),
      fields: keepsFields ? filled(notesOf(fields)) : undefined,
    }),
    check: draft.check,
  });
}

export function mockFile(draft: MockDraft): MockFile {
  const { base, graphql, websocket, responses, fallback } = draft;
  const idOf = (wanted: number | undefined) =>
    responses.find(({ key }) => key === wanted)?.id;
  const write = (matcher: MatcherDraft) => {
    const file = matcherFile(matcher, responses);
    return graphql ? writtenMatcher(file) : file;
  };
  const file = omitUndefined({
    schemaVersion: base?.schemaVersion,
    id: draft.id,
    method: draft.method,
    url: draft.isRegex
      ? regexOf({ value: draft.url, ignoreCase: draft.ignoreCase })
      : draft.url.trim(),
    graphql: graphql && graphqlFile(graphql),
    websocket: websocket && omitUndefined({ connect: idOf(websocket.connect) }),
    order: numberOf(draft.order),
    state: draft.store || undefined,
    default: idOf(fallback),
    responses: Object.fromEntries(
      responses.map((response) => [response.id, responseFile(response)]),
    ),
    matchers:
      draft.matchers.length > 0 || base?.matchers
        ? draft.matchers.map(write)
        : undefined,
    check: draft.check,
  });
  return withVersion(file);
}

export function isUnsaved(draft: MockDraft): boolean {
  if (!draft.base) return true;
  return (
    JSON.stringify(mockFile(draft)) !==
    JSON.stringify(mockFile(mockDraft(draft.base)))
  );
}

export function mergeFields(
  rows: readonly Row[],
  conditions: Record<string, ConditionValue>,
): Row[] {
  const { left } = jsonOfFields(rows);
  const written = rowsOf(conditions).map((row) => {
    const before = rows.find((other) => other.on && other.name === row.name);
    return before ? { ...row, key: before.key, note: before.note } : row;
  });
  const kept = rows.filter(
    (row) =>
      isNamed(row) &&
      !Object.hasOwn(conditions, row.name) &&
      (!row.on || left.includes(row.name)),
  );
  return [...written, ...kept];
}

export type JsonConditions =
  | { ok: true; fields: Record<string, ConditionValue> }
  | { ok: false; lossy?: true; problems: string[] };

export function conditionsInJson(text: string): JsonConditions {
  if (text.trim() === "") return { ok: true, fields: {} };
  const read = readJson(text);
  if (!read.ok) return { ok: false, problems: [] };
  if (read.lossy) return { ok: false, lossy: true, problems: [] };
  const { fields, problems } = fieldsFromJson(read.value);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, fields };
}

export function withJson(draft: MatcherDraft, json: string): MatcherDraft {
  const read = conditionsInJson(json);
  return read.ok
    ? { ...draft, json, fields: mergeFields(draft.fields, read.fields) }
    : { ...draft, json };
}

export function withBodyMode(
  draft: MatcherDraft,
  bodyMode: BodyMode,
): MatcherDraft {
  if (bodyMode === "json") {
    return { ...draft, bodyMode, json: jsonOfFields(draft.fields).text };
  }
  const isTyped = draft.headers.some((row) => isHeader(row, "content-type"));
  return bodyMode === "form" && !isTyped
    ? { ...draft, bodyMode, headers: [...draft.headers, formHeader()] }
    : { ...draft, bodyMode };
}

export function withWhen(
  draft: MatcherDraft,
  when: MatcherDraft["when"],
): MatcherDraft {
  return when === "connect"
    ? { ...draft, when, bodyMode: "none" }
    : { ...draft, when };
}

export type DraftProblem =
  | {
      code: "status" | "delay" | "json" | "actionJson";
      response: string;
    }
  | {
      code: "message";
      response: string;
      position: number;
      problem: MessageProblem | "afterEnd";
    }
  | { code: "matcherJson"; matcher: string }
  | { code: "duplicateRow"; matcher: string; name: string }
  | { code: "duplicateId"; id: string }
  | { code: "order" };

function repeated(names: readonly string[]): string[] {
  return [
    ...new Set(names.filter((name, index) => names.indexOf(name) !== index)),
  ];
}

function responseProblems(draft: ResponseDraft): DraftProblem[] {
  const { id: response, action, actionValue } = draft;
  const problems: DraftProblem[] = [];
  if (!isStatus(draft.status)) problems.push({ code: "status", response });
  if (!isDelay(draft.delayMs)) problems.push({ code: "delay", response });
  if (draft.bodyType === "json" && !readJson(draft.body).ok) {
    problems.push({ code: "json", response });
  }
  const needsValue =
    action === "add" || (action === "update" && actionValue.trim() !== "");
  if (needsValue && !readJson(actionValue).ok) {
    problems.push({ code: "actionJson", response });
  }
  return problems;
}

function socketProblems({
  id: response,
  messages,
}: ResponseDraft): DraftProblem[] {
  const end = messages.findIndex(({ kind }) => endsConnection(kind));
  return messages.flatMap((message, index) => {
    const problems: (MessageProblem | "afterEnd")[] = messageProblems(message);
    if (end >= 0 && index === end + 1) problems.push("afterEnd");
    return problems.map(
      (problem): DraftProblem => ({
        code: "message",
        response,
        position: index + 1,
        problem,
      }),
    );
  });
}

function matcherProblems(draft: MatcherDraft): DraftProblem[] {
  const { id: matcher, bodyMode, json } = draft;
  const names = (rows: readonly Row[], lower = false) =>
    repeated(
      rows
        .filter(isNamed)
        .map(({ name }) => (lower ? name.trim().toLowerCase() : name.trim())),
    );
  const problems = [
    ...names(draft.query),
    ...names(draft.headers, true),
    ...(["none", "regex"].includes(bodyMode) ? [] : names(draft.fields)),
  ].map((name): DraftProblem => ({ code: "duplicateRow", matcher, name }));
  return bodyMode === "json" && !conditionsInJson(json).ok
    ? [...problems, { code: "matcherJson", matcher }]
    : problems;
}

export function draftProblems(draft: MockDraft): DraftProblem[] {
  const { responses, matchers } = draft;
  const ids = [
    ...repeated(responses.map(({ id }) => id)),
    ...repeated(matchers.map(({ id }) => id)),
  ];
  return [
    ...(isOrder(draft.order) ? [] : [{ code: "order" } as const]),
    ...ids.map((id): DraftProblem => ({ code: "duplicateId", id })),
    ...matchers.flatMap(matcherProblems),
    ...responses.flatMap(responseProblems),
    ...responses.flatMap(socketProblems),
  ];
}

export function conditionsOfMatcher(draft: MatcherDraft): ConditionNode[] {
  return conditionsIn(matcherFile(draft, []));
}
