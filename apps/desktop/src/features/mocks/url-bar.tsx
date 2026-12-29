import {
  type Method,
  methods,
  regexProblem,
  urlPathProblem,
} from "@mockvia/schema";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { EngineText } from "../../app/failures.js";
import { useProject } from "../../app/project.js";
import { Card } from "../../components/ui/card.js";
import { TopField } from "../../components/ui/field.js";
import { FieldProblem, Input } from "../../components/ui/input.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import { autoId, withMatcher } from "../../model/changes.js";
import { type MockDraft, mockFile } from "../../model/draft.js";
import {
  type GraphqlDraft,
  type GraphqlKind,
  graphqlKinds,
  isGraphqlName,
} from "../../model/graphql.js";
import { isOrder } from "../../model/numbers.js";
import { splitUrl } from "../../model/rows.js";
import { useChecks } from "../projects/checks.js";
import { EndpointMethod } from "./endpoint.js";

const noStore = "";

export function withUrl(draft: MockDraft, url: string): MockDraft {
  if (draft.isRegex || !/\?|^https?:\/\//i.test(url)) return { ...draft, url };
  const { path, query } = splitUrl(url);
  if (query.length === 0) return { ...draft, url: path };
  const [first, ...others] = draft.matchers;
  const [matcher, rest] = first
    ? [first, others]
    : [{ ...withMatcher(draft).matcher, response: draft.fallback }, []];
  const known = matcher.query.map(({ name }) => name);
  const added = query.filter(({ name }) => !known.includes(name));
  return {
    ...draft,
    url: path,
    matchers: [{ ...matcher, query: [...matcher.query, ...added] }, ...rest],
  };
}

function TryUrl({ draft }: { draft: MockDraft }) {
  const { t } = useTranslation("mocks");
  const call = useCall();
  const [sample, setSample] = useState("");
  const { url } = mockFile(draft);
  const { data } = useQuery({
    queryKey: ["url.try", url, sample],
    queryFn: () => call("url.try", { url, sample }),
    enabled: sample !== "",
    placeholderData: (before) => before,
  });
  const params = Object.entries(data?.params ?? {});
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={t("tryUrl")}
        placeholder={t("tryUrlHint")}
        className="max-w-[320px] font-mono"
        value={sample}
        onChange={({ target }) => setSample(target.value)}
      />
      {data && sample !== "" && (
        <span
          role="status"
          className={data.matched ? "text-passed" : "text-warning"}
        >
          {t(data.matched ? "urlMatched" : "urlMissed")}
          {params.length > 0 && (
            <span className="ml-2 font-mono text-muted text-xs">
              {params.map(([name, value]) => `${name} = ${value}`).join(", ")}
            </span>
          )}
        </span>
      )}
    </div>
  );
}

function OperationFields({
  graphql,
  onChange,
}: {
  graphql: GraphqlDraft;
  onChange(graphql: GraphqlDraft): void;
}) {
  const { t } = useTranslation("mocks");
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-muted text-xs">{t("operationKind")}</span>
        <Select<GraphqlKind>
          label={t("operationKind")}
          className="w-[150px]"
          value={graphql.kind}
          options={graphqlKinds.map((value) => ({
            value,
            label: t(`operationKinds.${value}`),
          }))}
          onChange={(kind) => onChange({ ...graphql, kind })}
        />
      </div>
      {(["operation", "field"] as const).map((name) => (
        <TopField key={name} label={t(name)} className="w-[240px]">
          {(fieldId) => (
            <>
              <Input
                id={fieldId}
                className="font-mono"
                placeholder={t(`${name}Hint`)}
                value={graphql[name]}
                aria-invalid={!isGraphqlName(graphql[name])}
                onChange={({ target }) =>
                  onChange({ ...graphql, [name]: target.value })
                }
              />
              {!isGraphqlName(graphql[name]) && (
                <FieldProblem>{t("nameProblem")}</FieldProblem>
              )}
            </>
          )}
        </TopField>
      ))}
      <p className="basis-full text-muted text-xs">{t("operationHelp")}</p>
    </div>
  );
}

export function UrlBar({
  draft,
  takenIds,
  onChange,
}: {
  draft: MockDraft;
  takenIds: readonly string[];
  onChange(draft: MockDraft): void;
}) {
  const { t } = useTranslation(["mocks", "editor"]);
  const { stores } = useProject();
  const checks = useChecks();
  const { id, method, graphql, websocket, url, isRegex, order, store } = draft;
  const change = (next: MockDraft) =>
    onChange(next.autoId ? { ...next, id: autoId(next, takenIds) } : next);
  const problem = isRegex ? regexProblem(url) : urlPathProblem(url);
  const idProblem = checks.id(id, takenIds);
  const isPattern = isRegex || /[:*]/.test(url);
  return (
    <Card className="flex flex-col gap-2.5 p-3">
      {graphql && (
        <OperationFields
          graphql={graphql}
          onChange={(next) => change({ ...draft, graphql: next })}
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {graphql || websocket ? (
          <EndpointMethod
            method={method}
            graphql={graphql}
            websocket={websocket}
          />
        ) : (
          <Select<Method>
            label={t("method")}
            className="w-[108px] font-mono"
            value={method}
            options={methods.map((value) => ({ value, label: value }))}
            onChange={(next) => change({ ...draft, method: next })}
          />
        )}
        <Input
          aria-label={t("url")}
          className="max-w-[640px] flex-1 font-mono"
          placeholder={isRegex ? "/orders/\\d+" : "/orders/:id"}
          value={url}
          aria-invalid={problem !== undefined}
          onChange={({ target }) => change(withUrl(draft, target.value))}
        />
        <Segmented
          label={t("urlKind")}
          value={isRegex ? "regex" : "path"}
          options={[
            { value: "path", label: t("path") },
            { value: "regex", label: t("regex") },
          ]}
          onChange={(kind) => change({ ...draft, isRegex: kind === "regex" })}
        />
        {isRegex && (
          <Tick
            label={t("editor:ignoreCase")}
            checked={draft.ignoreCase}
            onChange={(ignoreCase) => change({ ...draft, ignoreCase })}
          />
        )}
      </div>
      {websocket && <p className="text-muted text-xs">{t("websocketHelp")}</p>}
      {problem && (
        <FieldProblem>
          <EngineText text={problem} />
        </FieldProblem>
      )}
      {isPattern && !problem && <TryUrl draft={draft} />}
      <div className="flex flex-wrap items-start gap-4">
        <TopField label={t("id")} className="w-[240px]">
          {(fieldId) => (
            <>
              <Input
                id={fieldId}
                className="font-mono"
                value={id}
                aria-invalid={idProblem !== undefined}
                onChange={({ target }) =>
                  onChange({ ...draft, id: target.value, autoId: false })
                }
              />
              {idProblem && <FieldProblem>{idProblem}</FieldProblem>}
            </>
          )}
        </TopField>
        {stores.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-muted text-xs">{t("store")}</span>
            <Select
              label={t("store")}
              className="w-[180px]"
              value={store}
              options={[
                { value: noStore, label: t("noStore") },
                ...stores.map(({ name }) => ({ value: name, label: name })),
              ]}
              onChange={(next) => onChange({ ...draft, store: next })}
            />
          </div>
        )}
        {isRegex && (
          <TopField label={t("order")} className="w-[90px]">
            {(fieldId) => (
              <>
                <Input
                  id={fieldId}
                  className="font-mono"
                  inputMode="numeric"
                  placeholder="0"
                  title={t("orderHelp")}
                  value={order}
                  aria-invalid={!isOrder(order)}
                  onChange={({ target }) =>
                    onChange({ ...draft, order: target.value })
                  }
                />
              </>
            )}
          </TopField>
        )}
      </div>
    </Card>
  );
}
