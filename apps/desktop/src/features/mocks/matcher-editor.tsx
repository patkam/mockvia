import { regexProblem } from "@mockvia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { Notice } from "../../components/ui/card.js";
import { Field } from "../../components/ui/field.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { Tabs } from "../../components/ui/tabs.js";
import { Tick } from "../../components/ui/tick.js";
import type { MockKind } from "../../model/changes.js";
import {
  type BodyMode,
  conditionsInJson,
  jsonOfFields,
  type MatcherDraft,
  withBodyMode,
  withJson,
  withWhen,
} from "../../model/draft.js";
import { isNamed, type Row } from "../../model/rows.js";
import { fieldCheck, headerNames, regexCheck } from "./checks.js";
import { GroupEditor } from "./group-editor.js";
import { KeyValueTable } from "./key-value-table.js";
import { useKind } from "./kind-context.js";

const modesOf: Readonly<Record<MockKind, readonly BodyMode[]>> = {
  rest: ["none", "json", "fields", "form", "regex"],
  graphql: ["none", "json", "fields"],
  websocket: ["none", "json", "fields", "regex"],
};
const tabNames = ["params", "headers", "body", "state"] as const;
const bodyFirstTabs = ["body", "headers", "params", "state"] as const;
const connectTabs = ["params", "headers", "state"] as const;
const moments = ["message", "connect"] as const;
const emptiness = ["any", "empty", "filled"] as const;

type Tab = "params" | "headers" | "body" | "state";

interface EditorProps {
  matcher: MatcherDraft;
  onChange(matcher: MatcherDraft): void;
}

const countOf = (rows: readonly Row[]) =>
  rows.filter((row) => row.on && isNamed(row)).length;

function JsonConditions({ matcher, onChange }: EditorProps) {
  const { t } = useTranslation("editor");
  const isGraphql = useKind() === "graphql";
  const read = conditionsInJson(matcher.json);
  const { left } = jsonOfFields(matcher.fields);
  return (
    <>
      <p className="text-muted text-xs">
        {t(isGraphql ? "variablesHelp" : "jsonHelp")}
      </p>
      <JsonEditor
        label={t(isGraphql ? "variablesJson" : "bodyJson")}
        optional
        value={matcher.json}
        onChange={(json) => onChange(withJson(matcher, json))}
      />
      {!read.ok && read.lossy && <FieldProblem>{t("bigNumber")}</FieldProblem>}
      {!read.ok &&
        read.problems.map((problem) => (
          <FieldProblem key={problem}>
            <EngineText text={problem} />
          </FieldProblem>
        ))}
      {left.length > 0 && (
        <Notice
          tone="warning"
          title={t("leftFields", { names: left.join(", ") })}
        />
      )}
    </>
  );
}

function RegexBody({ matcher, onChange }: EditorProps) {
  const { t } = useTranslation("editor");
  const { regex } = matcher;
  const problem = regex.value === "" ? undefined : regexProblem(regex.value);
  return (
    <>
      <p className="text-muted text-xs">{t("bodyRegexHelp")}</p>
      <TextArea
        aria-label={t("bodyRegex")}
        rows={4}
        className="font-mono"
        value={regex.value}
        aria-invalid={problem !== undefined}
        onChange={({ target }) =>
          onChange({ ...matcher, regex: { ...regex, value: target.value } })
        }
      />
      {problem && (
        <FieldProblem>
          <EngineText text={problem} />
        </FieldProblem>
      )}
      <Tick
        label={t("ignoreCase")}
        checked={regex.ignoreCase}
        onChange={(ignoreCase) =>
          onChange({ ...matcher, regex: { ...regex, ignoreCase } })
        }
      />
    </>
  );
}

function BodyTab({ matcher, onChange }: EditorProps) {
  const { t } = useTranslation("editor");
  const kind = useKind();
  const isGraphql = kind === "graphql";
  const isWebsocket = kind === "websocket";
  const { bodyMode } = matcher;
  const modes = [...new Set<BodyMode>([...modesOf[kind], bodyMode])];
  return (
    <>
      <div>
        <Segmented<BodyMode>
          label={t(
            isGraphql
              ? "variablesMode"
              : isWebsocket
                ? "messageMode"
                : "bodyMode",
          )}
          value={bodyMode}
          options={modes.map((value) => ({
            value,
            label: t(
              isGraphql && value === "none"
                ? "anyVariables"
                : isWebsocket && value === "none"
                  ? "anyMessage"
                  : `bodyModes.${value}`,
            ),
          }))}
          onChange={(mode) => onChange(withBodyMode(matcher, mode))}
        />
      </div>
      {bodyMode === "none" && (
        <p className="text-soft">
          {t(isGraphql ? "variablesNoneHelp" : "bodyNoneHelp")}
        </p>
      )}
      {bodyMode === "json" && (
        <JsonConditions matcher={matcher} onChange={onChange} />
      )}
      {(bodyMode === "fields" || bodyMode === "form") && (
        <KeyValueTable
          label={t(`bodyModes.${bodyMode}`)}
          conditions
          rows={matcher.fields}
          check={fieldCheck}
          above={
            <span className="text-muted text-xs">
              {t(
                isGraphql && bodyMode === "fields"
                  ? "variableFieldsHelp"
                  : `${bodyMode}Help`,
              )}
            </span>
          }
          onChange={(fields) => onChange({ ...matcher, fields })}
        />
      )}
      {bodyMode === "regex" && (
        <RegexBody matcher={matcher} onChange={onChange} />
      )}
    </>
  );
}

function StateTab({
  matcher,
  store,
  onChange,
}: EditorProps & { store: string }) {
  const { t } = useTranslation("editor");
  const { state } = matcher;
  const change = (next: Partial<MatcherDraft["state"]>) =>
    onChange({ ...matcher, state: { ...state, ...next } });
  if (store === "") return <p className="text-soft">{t("noStore")}</p>;
  return (
    <div className="flex flex-col gap-2.5">
      <Field label={t("storeIs", { store })}>
        <Select
          label={t("storeIs", { store })}
          className="w-[200px]"
          value={state.empty}
          options={emptiness.map((value) => ({
            value,
            label: t(`emptiness.${value}`),
          }))}
          onChange={(empty) => change({ empty })}
        />
      </Field>
      {(["has", "missing"] as const).map((name) => (
        <Field key={name} label={t(`state.${name}`)}>
          <Input
            aria-label={t(`state.${name}`)}
            className="max-w-[320px] font-mono"
            placeholder="{{params.id}}"
            value={state[name]}
            onChange={({ target }) => change({ [name]: target.value })}
          />
        </Field>
      ))}
    </div>
  );
}

export function MatcherTabs({
  matcher,
  store,
  onChange,
}: EditorProps & { store: string }) {
  const { t } = useTranslation("editor");
  const kind = useKind();
  const isGraphql = kind === "graphql";
  const isWebsocket = kind === "websocket";
  const names: readonly Tab[] = matcher.when
    ? connectTabs
    : isGraphql || isWebsocket
      ? bodyFirstTabs
      : tabNames;
  const { query, headers, bodyMode, fields, state } = matcher;
  const counts: Record<Tab, number> = {
    params: countOf(query),
    headers: countOf(headers),
    body: bodyMode === "none" ? 0 : bodyMode === "regex" ? 1 : countOf(fields),
    state:
      Number(state.empty !== "any") +
      Number(state.has !== "") +
      Number(state.missing !== ""),
  };
  const [tab, setTab] = useState<Tab>(
    () => names.find((name) => counts[name] > 0) ?? (names[0] as Tab),
  );
  const shown = names.includes(tab) ? tab : (names[0] as Tab);
  return (
    <>
      {isWebsocket && (
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label={t("moment")}
            value={matcher.when ?? "message"}
            options={moments.map((value) => ({
              value,
              label: t(`moments.${value}`),
            }))}
            onChange={(value) =>
              onChange(
                withWhen(matcher, value === "connect" ? value : undefined),
              )
            }
          />
          <span className="text-muted text-xs">
            {t(`momentHelp.${matcher.when ?? "message"}`)}
          </span>
        </div>
      )}
      <Tabs
        label={t("conditions")}
        value={shown}
        tabs={names.map((value) => ({
          value,
          label: t(
            value === "body" && isGraphql
              ? "tabs.variables"
              : value === "body" && isWebsocket
                ? "tabs.messages"
                : `tabs.${value}`,
          ),
          count: counts[value],
        }))}
        onChange={setTab}
      >
        {shown === "params" && (
          <KeyValueTable
            label={t("tabs.params")}
            conditions
            rows={query}
            check={regexCheck}
            above={
              <Tick
                label={t("exactQuery")}
                checked={matcher.exactQuery}
                onChange={(exactQuery) => onChange({ ...matcher, exactQuery })}
              />
            }
            onChange={(rows) => onChange({ ...matcher, query: rows })}
          />
        )}
        {shown === "headers" && (
          <KeyValueTable
            label={t("tabs.headers")}
            conditions
            rows={headers}
            names={headerNames}
            check={regexCheck}
            onChange={(rows) => onChange({ ...matcher, headers: rows })}
          />
        )}
        {shown === "body" && <BodyTab matcher={matcher} onChange={onChange} />}
        {shown === "state" && (
          <StateTab matcher={matcher} store={store} onChange={onChange} />
        )}
      </Tabs>
      <GroupEditor matcher={matcher} onChange={onChange} />
    </>
  );
}
