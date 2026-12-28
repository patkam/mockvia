import type { LogEntry, LoggedHeader } from "@mockvia/engine";
import { operationText } from "@mockvia/schema";
import { Download, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { EngineText, useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useLog } from "../../app/log.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { useProject, useReadOnly } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip, type Tone } from "../../components/ui/chip.js";
import { CopyButton } from "../../components/ui/copy-button.js";
import { Input } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Select } from "../../components/ui/select.js";
import { StatusChip } from "../../components/ui/status-chip.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { Tabs } from "../../components/ui/tabs.js";
import {
  kindOf,
  matcherOf,
  matcherOfMessage,
  mockOf,
  requestOf,
  testRequestOf,
  withMatcher,
} from "../../model/changes.js";
import { toCurl } from "../../model/curl.js";
import { mockDraft } from "../../model/draft.js";
import { isOpenSocket } from "../../model/sockets.js";
import { useDrafts } from "../mocks/drafts.js";
import { EndpointMethod, RequestName } from "../mocks/endpoint.js";
import { SendMessage } from "../mocks/send-message.js";
import { BodyText, TriedList } from "../mocks/test-panel.js";
import { SocketTimeline, useAnswerText } from "./socket-timeline.js";

const pageSize = 200;
const statusFilters = ["all", "2", "3", "4", "5", "none"] as const;
const outcomeFilters = [
  "all",
  "matcher",
  "default",
  "override",
  "no-matcher",
  "no-mock",
  "proxy",
  "cors-preflight",
  "connected",
] as const;

type StatusFilter = (typeof statusFilters)[number];
type OutcomeFilter = (typeof outcomeFilters)[number];
type SessionFilter = "all" | "none" | `in ${string}`;

const filterOf = (session: string): SessionFilter => `in ${session}`;

const outcomeTones: Readonly<Record<LogEntry["outcome"], Tone>> = {
  matcher: "passed",
  default: "neutral",
  override: "accent",
  "no-matcher": "warning",
  "no-mock": "failed",
  proxy: "accent",
  "cors-preflight": "neutral",
  connected: "neutral",
  manual: "accent",
};

export function isShown(
  entry: LogEntry,
  {
    path,
    status,
    outcome,
    session,
  }: {
    path: string;
    status: StatusFilter;
    outcome: OutcomeFilter;
    session: SessionFilter;
  },
): boolean {
  const text = path.trim().toLowerCase();
  const group = entry.status === null ? "none" : String(entry.status)[0];
  return (
    `${entry.websocket ? "WS" : entry.method} ${entry.url} ${entry.graphql ? operationText(entry.graphql) : ""} ${entry.mock ?? ""}`
      .toLowerCase()
      .includes(text) &&
    (status === "all" || group === status) &&
    (outcome === "all" || entry.outcome === outcome) &&
    (session === "all" ||
      session ===
        (entry.session === undefined ? "none" : filterOf(entry.session)))
  );
}

function Pairs({
  label,
  pairs,
}: {
  label: string;
  pairs: readonly LoggedHeader[];
}) {
  if (pairs.length === 0) return null;
  return (
    <section aria-label={label}>
      <h3 className="font-semibold text-xs">{label}</h3>
      <dl className="select-text font-mono text-xs">
        {pairs.map(({ name, value }) => (
          <div key={`${name}:${value}`} className="[overflow-wrap:anywhere]">
            <dt className="inline text-muted">{`${name}: `}</dt>
            <dd className="inline">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function LoggedText({
  label,
  body,
}: {
  label: string;
  body: LogEntry["body"];
}) {
  const { t } = useTranslation("log");
  if (body.size === 0) return <p className="text-soft">{t("noBody")}</p>;
  return (
    <>
      {body.truncated && (
        <p className="text-warning text-xs">
          {t("truncated", { size: body.size })}
        </p>
      )}
      <BodyText label={label} text={body.text} />
    </>
  );
}

function EntryStatus({ entry }: { entry: LogEntry }) {
  const { t } = useTranslation("log");
  const { status, websocket } = entry;
  if (status === null) return "–";
  if (!websocket) return <StatusChip status={status} />;
  const isOpen = isOpenSocket(entry);
  return (
    <Chip tone={isOpen ? "passed" : "neutral"}>
      {t(isOpen ? "open" : "closed")}
    </Chip>
  );
}

type DetailsTab = "messages" | "match" | "request" | "response";
const detailsTabs = ["match", "request", "response"] as const;
const socketTabs = ["messages", "match", "request"] as const;

function EntryDetails({ entry }: { entry: LogEntry }) {
  const { t } = useTranslation("log");
  const { mocks, server, project, remote } = useProject();
  const { open, set, openNew, takenIds } = useDrafts();
  const { go } = useNavigation();
  const { websocket } = entry;
  const tabs: readonly DetailsTab[] = websocket ? socketTabs : detailsTabs;
  const [tab, setTab] = useState<DetailsTab>(tabs[0] as DetailsTab);
  const request = requestOf(entry);
  const file = mocks.find(({ id }) => id === entry.mock);
  const address = server?.url ?? `http://localhost:${project.port ?? 4000}`;
  const addMatcher = (message?: string) => {
    if (!file) return;
    const { draft } = open[file.id] ?? { draft: mockDraft(file) };
    const { id, key } = withMatcher(draft).matcher;
    const kind = kindOf(draft);
    const isMessage = message !== undefined;
    const matcher = {
      ...(isMessage
        ? matcherOfMessage(message, id)
        : matcherOf(request, id, kind)),
      key,
    };
    set(file.id, {
      draft: { ...draft, matchers: [...draft.matchers, matcher] },
      selection: { type: "matcher", key },
      request: {
        ...testRequestOf(request, kind),
        ...(isMessage && { websocket: "message", body: message }),
      },
    });
    go({ name: "mock", draft: file.id });
  };
  return (
    <Card
      aria-label={t("details")}
      className="flex min-w-0 flex-col gap-2.5 p-3"
    >
      <p className="select-text font-mono text-xs [overflow-wrap:anywhere]">
        <EndpointMethod {...entry} /> <RequestName {...entry} />
      </p>
      {entry.session !== undefined && (
        <p className="select-text text-soft text-xs [overflow-wrap:anywhere]">
          {t("inSession", { session: entry.session })}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {!websocket && (
          <CopyButton
            label={t("copyCurl")}
            text={() => toCurl(entry, address)}
          />
        )}
        {file && !remote && (
          <>
            <Button size="small" onClick={() => addMatcher()}>
              {t("addMatcher")}
            </Button>
            <Button
              size="small"
              onClick={() => go({ name: "mock", draft: file.id })}
            >
              {t("openMock")}
            </Button>
          </>
        )}
        {!remote && (
          <Button
            size="small"
            look={file ? "plain" : "primary"}
            onClick={() =>
              openNew(mockOf(request, takenIds), {
                request: testRequestOf(request),
              })
            }
          >
            {t("createMock")}
          </Button>
        )}
      </div>
      <Tabs
        label={t("details")}
        value={tab}
        tabs={tabs.map((value) => ({
          value,
          label: t(`tabs.${value}`),
          ...(value === "messages" && { count: websocket?.count ?? 0 }),
        }))}
        onChange={setTab}
      >
        {tab === "messages" && websocket && (
          <>
            {file && isOpenSocket(entry) && (
              <SendMessage mock={file} connection={entry.id} />
            )}
            <SocketTimeline
              socket={websocket}
              onAddMatcher={file && !remote ? addMatcher : undefined}
            />
          </>
        )}
        {tab === "match" && (
          <>
            <p>
              {websocket && entry.outcome === "default"
                ? t("onConnectHelp")
                : t(`outcomeHelp.${entry.outcome}`)}
            </p>
            <TriedList tried={entry.tried} />
            {entry.warnings.map((warning) => (
              <Notice
                key={warning}
                tone="warning"
                title={<EngineText text={warning} />}
              />
            ))}
          </>
        )}
        {tab === "request" && (
          <>
            <Pairs label={t("params")} pairs={entry.query} />
            <Pairs label={t("headers")} pairs={entry.headers} />
            <LoggedText label={t("requestBody")} body={entry.body} />
          </>
        )}
        {tab === "response" && (
          <>
            <p className="flex items-center gap-2">
              {entry.status === null ? (
                <Chip tone="failed">{t("noStatus")}</Chip>
              ) : (
                <StatusChip status={entry.status} />
              )}
              {entry.durationMs !== undefined && (
                <span className="text-muted text-xs">
                  {t("duration", { ms: Math.round(entry.durationMs) })}
                </span>
              )}
            </p>
            <Pairs label={t("headers")} pairs={entry.responseHeaders} />
            <LoggedText label={t("responseBody")} body={entry.responseBody} />
          </>
        )}
      </Tabs>
    </Card>
  );
}

export function LogPage({ session: opened }: { session?: string | undefined }) {
  const { t } = useTranslation(["log", "layout", "common"]);
  const { path, project, server } = useProject();
  const isReadOnly = useReadOnly();
  const language = useLanguage();
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const { data: entries } = useLog(path);
  const [wanted, setWanted] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [outcome, setOutcome] = useState<OutcomeFilter>("all");
  const [session, setSession] = useState<SessionFilter>(
    opened === undefined ? "all" : filterOf(opened),
  );
  const [most, setMost] = useState(pageSize);
  const [selected, setSelected] = useState<number>();
  const answerText = useAnswerText();
  const time = new Intl.DateTimeFormat(language, { timeStyle: "medium" });

  if (!entries) return <p role="status">{t("common:loading")}</p>;
  const found = entries
    .filter((entry) =>
      isShown(entry, { path: wanted, status, outcome, session }),
    )
    .reverse();
  const sessions = [
    ...new Set([opened, ...entries.map((entry) => entry.session)]),
  ].filter((name) => name !== undefined);
  const current = entries.find(({ id }) => id === selected);
  const exportHar = () =>
    attempt(async () => {
      const to = await platform.pickSaveFile(`${project.name}.har`);
      if (to !== undefined) await call("log.export", { path, to });
    });
  return (
    <>
      <PageHeader title={t("layout:log")}>
        {entries.length > 0 && (
          <>
            <Button onClick={exportHar}>
              <Download size={14} aria-hidden />
              {t("export")}
            </Button>
            <Button
              disabled={isReadOnly}
              onClick={() => attempt(() => call("log.clear", { path }))}
            >
              <Trash2 size={14} aria-hidden />
              {t("clear")}
            </Button>
          </>
        )}
      </PageHeader>
      {entries.length === 0 ? (
        <EmptyCard title={t("empty")}>
          {server ? t("emptyHelp", { url: server.url }) : t("emptyStopped")}
        </EmptyCard>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              aria-label={t("common:search")}
              placeholder={t("searchHint")}
              className="max-w-[280px]"
              value={wanted}
              onChange={({ target }) => setWanted(target.value)}
            />
            <Select
              label={t("status")}
              className="w-[150px]"
              value={status}
              options={statusFilters.map((value) => ({
                value,
                label: t(`statusFilters.${value}`),
              }))}
              onChange={setStatus}
            />
            <Select
              label={t("outcome")}
              className="w-[210px]"
              value={outcome}
              options={outcomeFilters.map((value) => ({
                value,
                label:
                  value === "all" ? t("allOutcomes") : t(`outcomes.${value}`),
              }))}
              onChange={setOutcome}
            />
            {sessions.length > 0 && (
              <Select
                label={t("session")}
                className="w-[210px]"
                value={session}
                options={[
                  { value: "all", label: t("allSessions") },
                  { value: "none", label: t("noSession") },
                  ...sessions.map((name) => ({
                    value: filterOf(name),
                    label: name,
                  })),
                ]}
                onChange={setSession}
              />
            )}
            <span className="text-muted text-xs">
              {t("count", { count: found.length })}
            </span>
          </div>
          <div className="grid grid-cols-1 items-start gap-3 min-[1100px]:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col items-start gap-2">
              <Table aria-label={t("layout:log")}>
                <thead>
                  <tr>
                    <HeadCell className="w-[86px]">{t("time")}</HeadCell>
                    <HeadCell className="w-[76px]">{t("method")}</HeadCell>
                    <HeadCell>{t("url")}</HeadCell>
                    <HeadCell className="w-[62px]">{t("status")}</HeadCell>
                    <HeadCell className="w-[34%]">{t("answeredBy")}</HeadCell>
                  </tr>
                </thead>
                <tbody>
                  {found.slice(0, most).map((entry) => (
                    <tr
                      key={entry.id}
                      className={
                        entry.id === selected ? "bg-selected" : "hover:bg-hover"
                      }
                    >
                      <Cell className="text-muted text-xs">
                        {time.format(new Date(entry.time))}
                      </Cell>
                      <Cell>
                        <EndpointMethod {...entry} />
                      </Cell>
                      <Cell>
                        <button
                          type="button"
                          aria-pressed={entry.id === selected}
                          title={entry.url}
                          onClick={() => setSelected(entry.id)}
                          className="block w-full truncate text-left font-mono text-xs hover:underline"
                        >
                          <RequestName {...entry} />
                        </button>
                      </Cell>
                      <Cell>
                        <EntryStatus entry={entry} />
                      </Cell>
                      <Cell className="truncate">
                        <Chip tone={outcomeTones[entry.outcome]}>
                          {answerText({
                            ...entry,
                            isConnect: entry.websocket !== undefined,
                          })}
                        </Chip>
                      </Cell>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {found.length === 0 && <p>{t("notFound")}</p>}
              {found.length > most && (
                <Button onClick={() => setMost(most + pageSize)}>
                  {t("showMore", { count: found.length - most })}
                </Button>
              )}
            </div>
            {current ? (
              <EntryDetails key={current.id} entry={current} />
            ) : (
              <p className="p-3 text-soft">{t("chooseOne")}</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
