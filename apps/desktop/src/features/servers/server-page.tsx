import type { ReloadedRemote } from "@mockvia/protocol";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { CopyButton } from "../../components/ui/copy-button.js";
import { Field } from "../../components/ui/field.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { useConnectServer } from "./connect-server.js";
import { RemoveServerButton } from "./remove-server.js";

function ReloadCard() {
  const { t } = useTranslation("servers");
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const [working, setWorking] = useState(false);
  const [reloaded, setReloaded] = useState<ReloadedRemote>();
  const reload = async () => {
    setWorking(true);
    setReloaded(undefined);
    await attempt(async () => {
      setReloaded(await call("remote.reload", { path }));
    });
    setWorking(false);
  };
  return (
    <Card className="flex flex-col items-start gap-2 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={working} onClick={reload}>
          <RotateCw size={14} aria-hidden />
          {t("reload")}
        </Button>
        {reloaded && (
          <span role="status" className="text-soft">
            {t("reloaded", { count: reloaded.mocks })}
            {reloaded.commit !== null &&
              ` · ${t("commit", { commit: reloaded.commit.slice(0, 7) })}`}
          </span>
        )}
      </div>
      <p className="max-w-[640px] text-muted text-xs">{t("reloadHelp")}</p>
    </Card>
  );
}

export function ServerPage() {
  const { t } = useTranslation("servers");
  const { path, project, mocks, server, remote, problems } = useProject();
  const { go } = useNavigation();
  const connect = useConnectServer();
  return (
    <>
      <PageHeader title={project.name} above={t("server")}>
        <Button onClick={() => connect(path)}>{t("changeToken")}</Button>
        <RemoveServerButton url={path} name={project.name} />
      </PageHeader>
      {remote?.readOnly && (
        <Notice tone="warning" title={t("readOnly")}>
          <p>{t("readOnlyHelp")}</p>
        </Notice>
      )}
      {problems.length > 0 && (
        <Notice tone="failed" title={t("problems")}>
          <ProblemList problems={problems} />
        </Notice>
      )}
      <Card className="flex flex-col gap-3 p-3.5">
        <Field label={t("mockUrl")} help={t("mockUrlHelp")}>
          <div className="flex items-center gap-2">
            <code className="select-text rounded bg-track px-2 py-1 font-mono text-[15px] [overflow-wrap:anywhere]">
              {server?.url}
            </code>
            <CopyButton text={server?.url ?? ""} />
          </div>
        </Field>
        <Field label={t("control")}>
          <span className="select-text pt-1 font-mono text-xs [overflow-wrap:anywhere]">
            {path}
          </span>
        </Field>
        <Field label={t("folder")}>
          <span className="select-text pt-1 font-mono text-xs [overflow-wrap:anywhere]">
            {remote?.folder}
          </span>
        </Field>
        <Field label={t("version")}>
          <span className="pt-1">
            <Chip>{remote?.version}</Chip>
          </span>
        </Field>
        <Field label={t("mocks")}>
          <div className="flex items-center gap-2">
            {t("mockCount", { count: mocks.length })}
            <Button size="small" onClick={() => go({ name: "mocks" })}>
              {t("seeMocks")}
            </Button>
          </div>
        </Field>
      </Card>
      <ReloadCard />
    </>
  );
}
