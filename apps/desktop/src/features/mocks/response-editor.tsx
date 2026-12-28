import {
  defaultFakeLocale,
  fakeLocales,
  faults,
  templateProblem,
} from "@mockvia/schema";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useProject } from "../../app/project.js";
import { Field, TopField } from "../../components/ui/field.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { Tabs } from "../../components/ui/tabs.js";
import { languageNames } from "../../i18n/index.js";
import type { BodyType, ResponseDraft } from "../../model/draft.js";
import { isDelay, isStatus } from "../../model/numbers.js";
import { isNamed } from "../../model/rows.js";
import { type Suggestion, suggestionsWith } from "../../model/suggestions.js";
import { headerNames, templateCheck } from "./checks.js";
import { KeyValueTable } from "./key-value-table.js";
import { useKind } from "./kind-context.js";
import { MessageList } from "./message-editor.js";

const bodyTypes = ["json", "text", "none"] as const;
const actions = ["none", "add", "update", "remove", "clear"] as const;
const fakeChoices = ["project", ...fakeLocales] as const;
const faultKinds = ["none", ...faults] as const;
const knownStatuses = [
  200, 201, 202, 204, 301, 302, 304, 400, 401, 403, 404, 405, 409, 410, 415,
  422, 429, 500, 502, 503, 504,
] as const;

type KnownStatus = (typeof knownStatuses)[number];
type Tab = "body" | "messages" | "headers" | "settings";

const httpTabs = ["body", "headers", "settings"] as const;
const socketTabs = ["messages", "settings"] as const;

interface EditorProps {
  response: ResponseDraft;
  store: string;
  suggestions: readonly Suggestion[];
  onChange(change: Partial<ResponseDraft>): void;
}

function TemplateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
}) {
  const problem = value === "" ? undefined : templateProblem(value);
  return (
    <Field label={label} problem={problem && <EngineText text={problem} />}>
      <Input
        aria-label={label}
        className="max-w-[320px] font-mono"
        placeholder="{{params.id}}"
        value={value}
        onChange={({ target }) => onChange(target.value)}
      />
    </Field>
  );
}

function BodyTab({ response, suggestions, onChange }: EditorProps) {
  const { t } = useTranslation("editor");
  const { bodyType, body, resource } = response;
  if (resource !== "") {
    return <p className="text-soft">{t("resourceBody", { resource })}</p>;
  }
  const problem = bodyType === "text" ? templateProblem(body) : undefined;
  return (
    <>
      <div>
        <Segmented<BodyType>
          label={t("bodyType")}
          value={bodyType}
          options={bodyTypes.map((value) => ({
            value,
            label: t(`bodyTypes.${value}`),
          }))}
          onChange={(next) =>
            onChange({
              bodyType: next,
              body: next === "json" && body.trim() === "" ? "{}" : body,
            })
          }
        />
      </div>
      {bodyType === "none" ? (
        <p className="text-soft">{t("noBody")}</p>
      ) : (
        <p className="text-muted text-xs">
          {t("templateHelp", { open: "{{" })}
        </p>
      )}
      {bodyType === "json" && (
        <JsonEditor
          label={t("responseBody")}
          value={body}
          templates
          suggestions={suggestions}
          minLines={8}
          onChange={(next) => onChange({ body: next })}
        />
      )}
      {bodyType === "text" && (
        <TextArea
          aria-label={t("responseBody")}
          rows={8}
          className="font-mono"
          value={body}
          onChange={({ target }) => onChange({ body: target.value })}
        />
      )}
      {problem && (
        <FieldProblem>
          <EngineText text={problem} />
        </FieldProblem>
      )}
    </>
  );
}

function SettingsTab({ response, store, suggestions, onChange }: EditorProps) {
  const { t } = useTranslation("editor");
  const isWebsocket = useKind() === "websocket";
  const { fault, fakeLocale, action, actionKey, actionValue } = response;
  return (
    <div className="flex flex-col gap-2.5">
      {!isWebsocket && (
        <Field label={t("fault")} help={t(`faultHelp.${fault}`)}>
          <Select
            label={t("fault")}
            className="w-[260px]"
            value={fault}
            options={faultKinds.map((value) => ({
              value,
              label: t(`faults.${value}`),
            }))}
            onChange={(next) => onChange({ fault: next })}
          />
        </Field>
      )}
      <Field label={t("fakeLocale")} help={t("fakeLocaleHelp")}>
        <Select
          label={t("fakeLocale")}
          className="w-[260px]"
          value={fakeLocale}
          options={fakeChoices.map((value) => ({
            value,
            label:
              value === "project"
                ? t("fakeLocaleOfProject")
                : languageNames[value],
          }))}
          onChange={(next) => onChange({ fakeLocale: next })}
        />
      </Field>
      {response.resource !== "" ? null : store === "" ? (
        <p className="text-soft">{t("noStore")}</p>
      ) : (
        <>
          <Field label={t("action", { store })}>
            <Select
              label={t("action", { store })}
              className="w-[260px]"
              value={action}
              options={actions.map((value) => ({
                value,
                label: t(`actions.${value}`),
              }))}
              onChange={(next) =>
                onChange({
                  action: next,
                  actionValue:
                    next === "add" && actionValue === ""
                      ? "{{body}}"
                      : actionValue,
                })
              }
            />
          </Field>
          {(action === "update" || action === "remove") && (
            <TemplateInput
              label={t("actionKey")}
              value={actionKey}
              onChange={(next) => onChange({ actionKey: next })}
            />
          )}
          {(action === "add" || action === "update") && (
            <Field
              label={t("actionValue")}
              help={action === "update" && t("actionValueHelp")}
            >
              <div className="w-full">
                <JsonEditor
                  key={action}
                  label={t("actionValue")}
                  value={actionValue}
                  templates
                  optional={action === "update"}
                  suggestions={suggestions}
                  minLines={3}
                  onChange={(next) => onChange({ actionValue: next })}
                />
              </div>
            </Field>
          )}
        </>
      )}
    </div>
  );
}

export function ResponseTop({
  response,
  onChange,
}: Pick<EditorProps, "response" | "onChange">) {
  const { t } = useTranslation("editor");
  const language = useLanguage();
  const isWebsocket = useKind() === "websocket";
  const { label, status, delayMs } = response;
  const known = knownStatuses.find((code) => String(code) === status.trim());
  return (
    <div className="flex flex-wrap items-start gap-3">
      {response.resource === "" && !isWebsocket && (
        <TopField label={t("status")} className="w-[92px]">
          {(fieldId) => (
            <>
              <Input
                id={fieldId}
                className="font-mono"
                inputMode="numeric"
                list="known-statuses"
                placeholder="200"
                value={status}
                aria-invalid={!isStatus(status)}
                onChange={({ target }) => onChange({ status: target.value })}
              />
              <datalist id="known-statuses">
                {knownStatuses.map((code) => (
                  <option key={code} value={code}>
                    {t(`statuses.${code}`)}
                  </option>
                ))}
              </datalist>
            </>
          )}
        </TopField>
      )}
      {!isWebsocket && (
        <TopField label={t("delay")} className="w-[110px]">
          {(fieldId) => (
            <>
              <Input
                id={fieldId}
                className="font-mono"
                inputMode="numeric"
                placeholder="0"
                value={delayMs}
                aria-invalid={!isDelay(delayMs)}
                onChange={({ target }) => onChange({ delayMs: target.value })}
              />
            </>
          )}
        </TopField>
      )}
      <TopField label={t("displayName")} className="min-w-[180px] flex-1">
        {(fieldId) => (
          <>
            <Input
              id={fieldId}
              placeholder={response.id}
              value={label[language] ?? ""}
              onChange={({ target }) => {
                const { [language]: _before, ...rest } = label;
                onChange({
                  label:
                    target.value === ""
                      ? rest
                      : { ...rest, [language]: target.value },
                });
              }}
            />
          </>
        )}
      </TopField>
      {!isWebsocket && (
        <p className="basis-full text-soft text-xs">
          {isStatus(status) ? (
            known && t(`statuses.${known as KnownStatus}`)
          ) : (
            <FieldProblem>{t("problems.status")}</FieldProblem>
          )}
          {!isDelay(delayMs) && (
            <FieldProblem>{t("problems.delay")}</FieldProblem>
          )}
        </p>
      )}
    </div>
  );
}

export function ResponseTabs({
  names: templateNames,
  ...given
}: Omit<EditorProps, "suggestions"> & { names: readonly string[] }) {
  const { t } = useTranslation("editor");
  const { project } = useProject();
  const { response, onChange } = given;
  const locale =
    response.fakeLocale === "project"
      ? (project.fake?.locale ?? defaultFakeLocale)
      : response.fakeLocale;
  const suggestions = useMemo(
    () => suggestionsWith(templateNames, locale),
    [templateNames, locale],
  );
  const props = { ...given, suggestions };
  const names: readonly Tab[] =
    useKind() === "websocket" ? socketTabs : httpTabs;
  const [tab, setTab] = useState<Tab>(names[0] as Tab);
  const counts: Record<Tab, number> = {
    body: 0,
    messages: response.messages.length,
    headers: response.headers.filter((row) => row.on && isNamed(row)).length,
    settings:
      Number(response.fault !== "none") +
      Number(response.fakeLocale !== "project") +
      Number(response.action !== "none"),
  };
  return (
    <Tabs
      label={t("response")}
      value={tab}
      tabs={names.map((value) => ({
        value,
        label: t(`tabs.${value}`),
        count: counts[value],
      }))}
      onChange={setTab}
    >
      {tab === "body" && <BodyTab {...props} />}
      {tab === "messages" && (
        <MessageList
          messages={response.messages}
          suggestions={suggestions}
          onChange={(messages) => onChange({ messages })}
        />
      )}
      {tab === "headers" && (
        <KeyValueTable
          label={t("tabs.headers")}
          rows={response.headers}
          names={headerNames}
          check={templateCheck}
          onChange={(headers) => onChange({ headers })}
        />
      )}
      {tab === "settings" && <SettingsTab {...props} />}
    </Tabs>
  );
}
