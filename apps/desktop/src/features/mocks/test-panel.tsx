import type { CheckedNode, Reply, TriedMatcher } from "@mockvia/engine";
import { type Method, methods } from "@mockvia/schema";
import { Check, ClipboardPaste, WandSparkles, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { EngineText, FailureText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { classNames } from "../../components/ui/class-names.js";
import { TopField } from "../../components/ui/field.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { StatusChip } from "../../components/ui/status-chip.js";
import { Tabs } from "../../components/ui/tabs.js";
import {
  kindOf,
  type TestRequest,
  testRequestOf,
} from "../../model/changes.js";
import {
  bodyOfTest,
  type GraphqlTest,
  isUnreadable,
  variablesIn,
} from "../../model/graphql.js";
import { formatJson, jsonProblem } from "../../model/json-text.js";
import { valuePhrase } from "../../model/sentence.js";
import { headerNames } from "./checks.js";
import { CurlDialog } from "./curl-dialog.js";
import { KeyValueTable } from "./key-value-table.js";
import { useWords } from "./sentence.js";

const moments = ["connect", "message"] as const;
const testMethods = methods.filter(
  (method): method is Exclude<Method, "ANY"> => method !== "ANY",
);

function ConditionResult({ node }: { node: CheckedNode }) {
  const { t } = useTranslation("test");
  const words = useWords();
  const Icon = node.matched ? Check : X;
  const icon = (
    <Icon
      size={12}
      aria-label={t(node.matched ? "matched" : "missed")}
      className={classNames(
        "mt-[3px] shrink-0",
        node.matched ? "text-passed" : "text-failed",
      )}
    />
  );
  if ("conditions" in node) {
    return (
      <li
        className={classNames(
          "flex gap-1 rounded",
          !node.matched && "bg-failed-soft",
        )}
      >
        {icon}
        <div className="min-w-0 flex-1">
          {t(`groups.${node.match}`)}
          <ConditionResults nodes={node.conditions} />
        </div>
      </li>
    );
  }
  const { part, name, is, message } = node;
  const wanted =
    is === undefined ? name : valuePhrase(words, name ?? "", is).trim();
  return (
    <li className="flex gap-1">
      {icon}
      <span
        className={classNames(
          "min-w-0 [overflow-wrap:anywhere]",
          node.matched && "text-muted",
        )}
      >
        <span className="text-muted">
          {t(`parts.${part}`)}
          {wanted !== undefined && (
            <span className="font-mono">{` ${wanted}`}</span>
          )}
          {message !== undefined && ": "}
        </span>
        {message !== undefined && <EngineText text={message} />}
      </span>
    </li>
  );
}

function ConditionResults({ nodes }: { nodes: readonly CheckedNode[] }) {
  return (
    <ul className="flex flex-col gap-0.5 text-xs">
      {[...nodes.entries()].map(([position, node]) => (
        <ConditionResult key={position} node={node} />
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
          <ConditionResults nodes={matcher.conditions} />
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

function MessagesView({
  messages,
}: {
  messages: NonNullable<Reply["messages"]>;
}) {
  const { t } = useTranslation("test");
  if (messages.length === 0) return null;
  return (
    <ol aria-label={t("messages")} className="flex flex-col gap-1.5">
      {[...messages.entries()].map(([position, message]) => (
        <li key={position}>
          <span className="text-muted text-xs">
            {t("after", { ms: message.delayMs })}
          </span>
          {message.kind === "message" ? (
            <pre className="max-h-[180px] select-text overflow-auto whitespace-pre-wrap font-mono text-xs [overflow-wrap:anywhere]">
              {message.text}
            </pre>
          ) : (
            <span className="block">
              <Chip tone="failed">{t(`actions.${message.kind}`)}</Chip>
              {message.kind === "close" && ` ${message.code} ${message.reason}`}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function ReplyView({ reply, mock }: { reply: Reply; mock: string }) {
  const { t } = useTranslation("test");
  const { match, status, body, headers, fault, warnings, stateChange } = reply;
  const { messages } = reply;
  const isOther = match.mock !== undefined && match.mock !== mock;
  const isOnConnect =
    match.websocket === "connect" && match.outcome === "default";
  const outcome = isOther
    ? "other-mock"
    : isOnConnect
      ? "on-connect"
      : match.outcome;
  const params = Object.entries(match.params);
  return (
    <div className="flex flex-col gap-2.5">
      <p className="flex flex-wrap items-center gap-1.5">
        {fault ? (
          <Chip tone="failed">{t(`faults.${fault}`)}</Chip>
        ) : messages ? null : (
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
            key: stateChange.key ?? "object",
          })}
        </p>
      )}
      {messages && <MessagesView messages={messages} />}
      {!fault && !messages && (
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

function GraphqlRequest({
  test,
  onChange,
  onKeep,
}: {
  test: GraphqlTest;
  onChange(test: GraphqlTest): void;
  onKeep: TestPanelProps["onKeep"];
}) {
  const { t } = useTranslation("test");
  const isWrong = variablesIn(test.variables) === undefined;
  return (
    <>
      <TopField label={t("query")}>
        {(id) => (
          <TextArea
            id={id}
            rows={9}
            spellCheck={false}
            className="font-mono"
            value={test.query}
            onChange={({ target }) =>
              onChange({ ...test, query: target.value })
            }
          />
        )}
      </TopField>
      {isUnreadable(test) && <FieldProblem>{t("notGraphql")}</FieldProblem>}
      <TopField label={t("variables")}>
        {(id) => (
          <TextArea
            id={id}
            rows={4}
            spellCheck={false}
            className="font-mono"
            value={test.variables}
            aria-invalid={isWrong}
            onChange={({ target }) =>
              onChange({ ...test, variables: target.value })
            }
          />
        )}
      </TopField>
      {isWrong && <FieldProblem>{t("notVariables")}</FieldProblem>}
      {onKeep && (
        <Button
          size="small"
          className="self-start"
          title={t("keepHelp")}
          disabled={isWrong || isUnreadable(test)}
          onClick={() => onKeep(bodyOfTest(test))}
        >
          {t("keep")}
        </Button>
      )}
    </>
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
  onKeep?: ((body: ReturnType<typeof bodyOfTest>) => void) | undefined;
}

export function TestPanel({
  mock,
  request,
  reply,
  error,
  blocked,
  onChange,
  onFill,
  onKeep,
}: TestPanelProps) {
  const { t } = useTranslation("test");
  const [tab, setTab] = useState<"body" | "headers">("body");
  const [pasting, setPasting] = useState(false);
  const change = (next: Partial<TestRequest>) =>
    onChange({ ...request, ...next });
  const { graphql, websocket } = request;
  const isConnect = websocket === "connect";
  const shown = isConnect ? "headers" : tab;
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
      <p className="text-muted text-xs">
        {t(websocket ? "socketHelp" : "help")}
      </p>
      {websocket && (
        <Segmented
          label={t("moment")}
          value={websocket}
          options={moments.map((value) => ({
            value,
            label: t(`moments.${value}`),
          }))}
          onChange={(next) => change({ websocket: next })}
        />
      )}
      <div className="flex gap-1.5">
        {!graphql && !websocket && (
          <Select
            label={t("method")}
            className="w-[104px] font-mono"
            value={request.method}
            options={[...new Set([...testMethods, request.method])].map(
              (value) => ({ value, label: value }),
            )}
            onChange={(method) => change({ method })}
          />
        )}
        <Input
          aria-label={t("url")}
          className="font-mono"
          value={request.url}
          onChange={({ target }) => change({ url: target.value })}
        />
      </div>
      <Tabs
        label={t("request")}
        value={shown}
        tabs={[
          ...(isConnect
            ? []
            : [
                {
                  value: "body" as const,
                  label: t(
                    graphql ? "graphql" : websocket ? "message" : "body",
                  ),
                },
              ]),
          {
            value: "headers" as const,
            label: t("headers"),
            count: request.headers.filter(({ on }) => on).length,
          },
        ]}
        onChange={setTab}
      >
        {shown === "body" && graphql ? (
          <GraphqlRequest
            test={graphql}
            onChange={(next) => change({ graphql: next })}
            onKeep={onKeep}
          />
        ) : shown === "body" ? (
          <>
            <TextArea
              aria-label={t(websocket ? "message" : "requestBody")}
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
          onRead={(read) =>
            onChange(
              testRequestOf(
                read,
                kindOf({
                  graphql,
                  websocket: websocket && {},
                }),
              ),
            )
          }
        />
      )}
    </Card>
  );
}
