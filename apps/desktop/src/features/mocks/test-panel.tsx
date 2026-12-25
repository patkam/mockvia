import type { Reply, TriedMatcher } from "@mockvia/engine";
import { type Method, methods } from "@mockvia/schema";
import { ClipboardPaste, WandSparkles } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { EngineText, FailureText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { Select } from "../../components/ui/select.js";
import { StatusChip } from "../../components/ui/status-chip.js";
import { Tabs } from "../../components/ui/tabs.js";
import { type TestRequest, testRequestOf } from "../../model/changes.js";
import { formatJson, jsonProblem } from "../../model/json-text.js";
import { headerNames } from "./checks.js";
import { CurlDialog } from "./curl-dialog.js";
import { KeyValueTable } from "./key-value-table.js";

const testMethods = methods.filter(
  (method): method is Exclude<Method, "ANY"> => method !== "ANY",
);

function Reasons({ matcher }: { matcher: TriedMatcher }) {
  const { t } = useTranslation("test");
  return (
    <ul className="flex list-disc flex-col gap-0.5 pl-4 text-xs">
      {matcher.mismatches.map(({ part, name, message }) => (
        <li
          key={`${part}.${name}.${message}`}
          className="[overflow-wrap:anywhere]"
        >
          <span className="text-muted">
            {t(`parts.${part}`)}
            {name !== undefined && (
              <span className="font-mono">{` ${name}`}</span>
            )}
            {": "}
          </span>
          <EngineText text={message} />
        </li>
      ))}
    </ul>
  );
}

export function TriedList({ tried }: { tried: readonly TriedMatcher[] }) {
  const { t } = useTranslation("test");
  if (tried.length === 0) return null;
  return (
    <ol aria-label={t("tried")} className="flex flex-col gap-1.5">
      {tried.map((matcher) => (
        <li key={matcher.id}>
          <span className="flex items-center gap-1.5">
            <Chip tone={matcher.matched ? "passed" : "neutral"}>
              {t(matcher.matched ? "matched" : "missed")}
            </Chip>
            <span className="font-semibold">{matcher.id}</span>
          </span>
          <Reasons matcher={matcher} />
        </li>
      ))}
    </ol>
  );
}

export function BodyText({ label, text }: { label: string; text: string }) {
  if (jsonProblem(text) === undefined) {
    return (
      <JsonEditor
        label={label}
        value={formatJson(text) as string}
        minLines={1}
      />
    );
  }
  return (
    <section aria-label={label}>
      <pre className="max-h-[46vh] select-text overflow-auto whitespace-pre-wrap rounded border border-line bg-faint p-2 font-mono text-xs [overflow-wrap:anywhere]">
        {text}
      </pre>
    </section>
  );
}

function ReplyView({ reply, mock }: { reply: Reply; mock: string }) {
  const { t } = useTranslation("test");
  const { match, status, body, headers, fault, warnings, stateChange } = reply;
  const isOther = match.mock !== undefined && match.mock !== mock;
  const outcome = isOther ? "other-mock" : match.outcome;
  const params = Object.entries(match.params);
  return (
    <div className="flex flex-col gap-2.5">
      <p className="flex flex-wrap items-center gap-1.5">
        {fault ? (
          <Chip tone="failed">{t(`faults.${fault}`)}</Chip>
        ) : (
          <StatusChip status={status} />
        )}
        <span>
          {t(`outcomes.${outcome}`, {
            matcher: match.matcher,
            response: match.response,
            mock: match.mock,
          })}
        </span>
      </p>
      {params.length > 0 && (
        <p className="select-text font-mono text-muted text-xs">
          {params.map(([name, value]) => `${name} = ${value}`).join(", ")}
        </p>
      )}
      {!isOther && <TriedList tried={match.tried} />}
      {warnings.map((warning) => (
        <Notice
          key={warning}
          tone="warning"
          title={<EngineText text={warning} />}
        />
      ))}
      {stateChange && (
        <p className="text-soft text-xs">
          {t(`changes.${stateChange.action}`, {
            store: stateChange.store,
            key: stateChange.key,
          })}
        </p>
      )}
      {!fault && (
        <>
          <ul className="select-text font-mono text-muted text-xs">
            {headers.map(([name, value]) => (
              <li key={`${name}:${value}`} className="[overflow-wrap:anywhere]">
                {`${name}: ${value}`}
              </li>
            ))}
          </ul>
          {body && <BodyText label={t("responseBody")} text={body} />}
        </>
      )}
    </div>
  );
}

export interface TestPanelProps {
  mock: string;
  request: TestRequest;
  reply: Reply | undefined;
  error: unknown;
  blocked: boolean;
  onChange(request: TestRequest): void;
  onFill(): void;
}

export function TestPanel({
  mock,
  request,
  reply,
  error,
  blocked,
  onChange,
  onFill,
}: TestPanelProps) {
  const { t } = useTranslation("test");
  const [tab, setTab] = useState<"body" | "headers">("body");
  const [pasting, setPasting] = useState(false);
  const change = (next: Partial<TestRequest>) =>
    onChange({ ...request, ...next });
  const formatted = formatJson(request.body);
  const result = (): ReactNode => {
    if (blocked) return <p className="text-soft">{t("fixFirst")}</p>;
    if (error) {
      return (
        <Notice tone="failed" title={t("cannotTest")}>
          <FailureText error={error} />
        </Notice>
      );
    }
    return reply && <ReplyView reply={reply} mock={mock} />;
  };
  return (
    <Card aria-label={t("title")} className="flex min-w-0 flex-col gap-2.5 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <h2 className="flex-1 font-semibold">{t("title")}</h2>
        <Button size="small" onClick={() => setPasting(true)}>
          <ClipboardPaste size={13} aria-hidden />
          {t("pasteCurl")}
        </Button>
        <Button size="small" title={t("fillHelp")} onClick={onFill}>
          <WandSparkles size={13} aria-hidden />
          {t("fill")}
        </Button>
      </div>
      <p className="text-muted text-xs">{t("help")}</p>
      <div className="flex gap-1.5">
        <Select
          label={t("method")}
          className="w-[104px] font-mono"
          value={request.method}
          options={[...new Set([...testMethods, request.method])].map(
            (value) => ({ value, label: value }),
          )}
          onChange={(method) => change({ method })}
        />
        <Input
          aria-label={t("url")}
          className="font-mono"
          value={request.url}
          onChange={({ target }) => change({ url: target.value })}
        />
      </div>
      <Tabs
        label={t("request")}
        value={tab}
        tabs={[
          { value: "body", label: t("body") },
          {
            value: "headers",
            label: t("headers"),
            count: request.headers.filter(({ on }) => on).length,
          },
        ]}
        onChange={setTab}
      >
        {tab === "body" ? (
          <>
            <TextArea
              aria-label={t("requestBody")}
              rows={5}
              className="font-mono"
              value={request.body}
              onChange={({ target }) => change({ body: target.value })}
            />
            {formatted !== undefined && formatted !== request.body && (
              <Button
                size="small"
                className="self-start"
                onClick={() => change({ body: formatted })}
              >
                {t("format")}
              </Button>
            )}
            {/^\s*[{[]/.test(request.body) && formatted === undefined && (
              <FieldProblem>{t("notJson")}</FieldProblem>
            )}
          </>
        ) : (
          <KeyValueTable
            label={t("headers")}
            rows={request.headers}
            names={headerNames}
            onChange={(headers) => change({ headers })}
          />
        )}
      </Tabs>
      <section
        aria-label={t("result")}
        aria-live="polite"
        className="flex flex-col gap-2 border-line border-t pt-2.5"
      >
        <h3 className="font-semibold">{t("result")}</h3>
        {result()}
      </section>
      {pasting && (
        <CurlDialog
          title={t("pasteCurl")}
          action={t("use")}
          onClose={() => setPasting(false)}
          onRead={(read) => onChange(testRequestOf(read))}
        />
      )}
    </Card>
  );
}
