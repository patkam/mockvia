import type { SessionInfo } from "@mockvia/engine";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useNavigation } from "../../app/navigation.js";
import { useProject, useReadOnly } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard } from "../../components/ui/card.js";
import { ChipButton } from "../../components/ui/chip.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { writeJson } from "../../model/json-text.js";
import { BodyText } from "../mocks/test-panel.js";

const pageSize = 100;
const refreshEveryMs = 60_000;

function StoreItems({ session, name }: { session: string; name: string }) {
  const { t } = useTranslation("sessions");
  const { path } = useProject();
  const { data } = useProjectQuery("state.read", { path, name, session });
  return data ? (
    <BodyText label={t("dataOf", { name })} text={writeJson(data)} />
  ) : null;
}

function SessionDetails({ session }: { session: SessionInfo }) {
  const { t } = useTranslation("sessions");
  const { path } = useProject();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const isReadOnly = useReadOnly();
  const [opened, setOpened] = useState<string>();
  const { name, activePreset } = session;
  const overrides = Object.entries(session.overrides);
  const stores = Object.entries(session.state);
  return (
    <Card
      aria-label={t("details")}
      className="flex min-w-0 flex-col gap-2.5 p-3"
    >
      <p className="select-text font-mono text-xs [overflow-wrap:anywhere]">
        {name}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Button size="small" onClick={() => go({ name: "log", session: name })}>
          {t("openLog")}
        </Button>
        <Button
          size="small"
          look="danger"
          disabled={isReadOnly}
          onClick={() => attempt(() => call("sessions.end", { path, name }))}
        >
          <Trash2 size={13} aria-hidden />
          {t("end")}
        </Button>
      </div>
      <h3 className="font-semibold text-xs">{t("overrides")}</h3>
      {activePreset && (
        <p className="text-soft text-xs">
          {t(activePreset.modified ? "presetModified" : "preset", {
            name: activePreset.name,
          })}
        </p>
      )}
      {overrides.length === 0 ? (
        <p className="text-soft">{t("noOverrides")}</p>
      ) : (
        <ul className="select-text font-mono text-xs">
          {overrides.map(([mock, response]) => (
            <li key={mock}>{`${mock} → ${response}`}</li>
          ))}
        </ul>
      )}
      <h3 className="font-semibold text-xs">{t("state")}</h3>
      {stores.length === 0 && <p className="text-soft">{t("noStores")}</p>}
      <div className="flex flex-wrap gap-1.5">
        {stores.map(([store, count]) => (
          <ChipButton
            key={store}
            pressed={store === opened}
            onClick={() => setOpened(store === opened ? undefined : store)}
          >
            {t("items", { name: store, count })}
          </ChipButton>
        ))}
      </div>
      {opened !== undefined && opened in session.state && (
        <StoreItems session={name} name={opened} />
      )}
    </Card>
  );
}

export function SessionsPage() {
  const { t } = useTranslation(["sessions", "layout", "common"]);
  const { path } = useProject();
  const language = useLanguage();
  const { data: sessions } = useProjectQuery(
    "sessions.read",
    { path },
    { refetchInterval: refreshEveryMs },
  );
  const [selected, setSelected] = useState<string>();
  const [most, setMost] = useState(pageSize);
  const time = new Intl.DateTimeFormat(language, { timeStyle: "medium" });
  if (!sessions) return <p role="status">{t("common:loading")}</p>;
  const current = sessions.find(({ name }) => name === selected);
  return (
    <>
      <PageHeader title={t("layout:sessions")} />
      {sessions.length === 0 ? (
        <EmptyCard title={t("empty")}>{t("emptyHelp")}</EmptyCard>
      ) : (
        <>
          <p className="text-soft">{t("help")}</p>
          <p className="text-muted text-xs">
            {t("count", { count: sessions.length })}
          </p>
          <div className="grid grid-cols-1 items-start gap-3 min-[1100px]:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col items-start gap-2">
              <Table aria-label={t("layout:sessions")}>
                <thead>
                  <tr>
                    <HeadCell>{t("name")}</HeadCell>
                    <HeadCell className="w-[110px]">{t("lastUsed")}</HeadCell>
                    <HeadCell className="w-[150px]">{t("overrides")}</HeadCell>
                  </tr>
                </thead>
                <tbody>
                  {sessions
                    .slice(0, most)
                    .map(({ name, lastUsedAt, overrides }) => {
                      const count = Object.keys(overrides).length;
                      return (
                        <tr
                          key={name}
                          className={
                            name === selected ? "bg-selected" : "hover:bg-hover"
                          }
                        >
                          <Cell>
                            <button
                              type="button"
                              aria-pressed={name === selected}
                              title={name}
                              onClick={() => setSelected(name)}
                              className="block w-full truncate text-left font-mono text-xs hover:underline"
                            >
                              {name}
                            </button>
                          </Cell>
                          <Cell className="text-muted text-xs">
                            {time.format(new Date(lastUsedAt))}
                          </Cell>
                          <Cell className="text-xs">
                            {count > 0 ? t("overrideCount", { count }) : "–"}
                          </Cell>
                        </tr>
                      );
                    })}
                </tbody>
              </Table>
              {sessions.length > most && (
                <Button onClick={() => setMost(most + pageSize)}>
                  {t("showMore", { count: sessions.length - most })}
                </Button>
              )}
            </div>
            {current ? (
              <SessionDetails key={current.name} session={current} />
            ) : (
              <p className="p-3 text-soft">{t("chooseOne")}</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
