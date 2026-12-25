import type { Recorded } from "@mockvia/protocol";
import { Circle, Save, Square } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard, Notice } from "../../components/ui/card.js";
import { CopyButton } from "../../components/ui/copy-button.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { RecordedCard } from "./recorded-mock.js";
import { TargetCard } from "./target-card.js";

const none: Recorded = {
  mocks: [],
  suggestions: [],
  skipped: [],
  missingVariables: [],
};
const mostPaths = 3;

const toggled = (keys: readonly string[], key: string, isIn: boolean) =>
  isIn ? [...keys, key] : keys.filter((other) => other !== key);

function shortList(paths: readonly string[]): string {
  const more = paths.length > mostPaths ? " …" : "";
  return `${paths.slice(0, mostPaths).join(", ")}${more}`;
}

export function RecordPage() {
  const { t } = useTranslation(["record", "layout", "common"]);
  const { path, project, server, recording } = useProject();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const [merge, setMerge] = useState<readonly string[]>([]);
  const [keepSecrets, setKeepSecrets] = useState<readonly string[]>([]);
  const [left, setLeft] = useState<readonly string[]>([]);
  const [saved, setSaved] = useState<readonly string[]>([]);
  const [working, setWorking] = useState(false);
  const choices = { merge: [...merge], keepSecrets: [...keepSecrets] };
  const { data = none } = useProjectQuery(
    "record.read",
    { path, ...choices },
    { placeholderData: (before: Recorded | undefined) => before },
  );
  const { mocks, suggestions, skipped, missingVariables } = data;
  const keys = mocks.map(({ key }) => key).filter((key) => !left.includes(key));
  const run = async (action: () => Promise<unknown>) => {
    setWorking(true);
    await attempt(action);
    setWorking(false);
  };
  const start = () =>
    run(async () => {
      setSaved([]);
      if (!server) await call("server.start", { path });
      await call("record.start", { path });
    });
  const save = () =>
    run(async () => {
      const result = await call("record.save", { path, ...choices, keys });
      setSaved(result.saved);
    });
  return (
    <>
      <PageHeader title={t("layout:record")}>
        {recording ? (
          <Button
            disabled={working}
            onClick={() => run(() => call("record.stop", { path }))}
          >
            <Square size={13} aria-hidden />
            {t("stop")}
          </Button>
        ) : (
          <Button
            look="primary"
            disabled={working || !project.proxy}
            onClick={start}
          >
            <Circle size={13} aria-hidden />
            {t("start")}
          </Button>
        )}
      </PageHeader>
      <TargetCard missingVariables={missingVariables} />
      {recording && server && (
        <Notice tone="passed" title={t("recording")}>
          <div className="flex flex-wrap items-center gap-2">
            {t("recordingHelp", { url: server.url })}
            <CopyButton text={server.url} label={t("copyUrl")} />
          </div>
        </Notice>
      )}
      {recording && !server && (
        <Notice tone="warning" title={t("serverStopped")}>
          <Button
            size="small"
            className="self-start"
            disabled={working}
            onClick={() => run(() => call("server.start", { path }))}
          >
            {t("startServer")}
          </Button>
        </Notice>
      )}
      {saved.length > 0 && (
        <Notice tone="passed" title={t("saved", { count: saved.length })}>
          <Button
            size="small"
            className="self-start"
            onClick={() => go({ name: "mocks" })}
          >
            {t("seeMocks")}
          </Button>
        </Notice>
      )}
      {skipped.length > 0 && (
        <Notice tone="warning" title={t("skipped", { count: skipped.length })}>
          <ul className="flex flex-col gap-0.5 text-xs">
            {skipped.map(({ method, path: url, reason }) => (
              <li
                key={`${reason} ${method} ${url}`}
                className="[overflow-wrap:anywhere]"
              >
                <code className="font-mono">{`${method} ${url}`}</code>
                {` ${t(`reasons.${reason}`)}`}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {mocks.length === 0 ? (
        saved.length === 0 && (
          <EmptyCard title={t("empty")}>
            {t(project.proxy ? "emptyHelp" : "emptyNoTarget")}
          </EmptyCard>
        )
      ) : (
        <section
          aria-label={t("recorded")}
          className="flex min-w-0 flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-[15px]">{t("recorded")}</h2>
            <span className="text-muted text-xs">{t("notSaved")}</span>
            <span className="flex-1" />
            <Button
              look="danger"
              disabled={working || keys.length === 0}
              onClick={() =>
                run(() =>
                  call("record.drop", { path, merge: choices.merge, keys }),
                )
              }
            >
              {t("drop")}
            </Button>
            <Button
              look="primary"
              disabled={working || keys.length === 0}
              onClick={save}
            >
              <Save size={13} aria-hidden />
              {t("save", { count: keys.length })}
            </Button>
          </div>
          {suggestions.map(({ key, url, paths }) => (
            <Notice
              key={key}
              tone="passed"
              title={t("sameButId", { count: paths.length })}
            >
              <p className="font-mono text-xs [overflow-wrap:anywhere]">
                {shortList(paths)}
              </p>
              <p className="text-soft text-xs">{t("mergeHelp")}</p>
              <Button
                size="small"
                className="self-start"
                onClick={() => setMerge(toggled(merge, key, true))}
              >
                {t("merge", { url })}
              </Button>
            </Notice>
          ))}
          {mocks.map((recorded) => {
            const { key } = recorded;
            return (
              <RecordedCard
                key={key}
                recorded={recorded}
                isChosen={!left.includes(key)}
                isHidden={!keepSecrets.includes(key)}
                onChoose={(chosen) => setLeft(toggled(left, key, !chosen))}
                onHide={(hidden) =>
                  setKeepSecrets(toggled(keepSecrets, key, !hidden))
                }
                onSplit={() => setMerge(toggled(merge, key, false))}
              />
            );
          })}
        </section>
      )}
    </>
  );
}
