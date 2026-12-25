import { defaultPort } from "@mockvia/schema";
import { Play, RotateCw, Square } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { CopyButton } from "../../components/ui/copy-button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { useChecks } from "./checks.js";

function ServerCard() {
  const { t } = useTranslation("projects");
  const { path, project, server } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const [working, setWorking] = useState(false);
  const port = project.port ?? defaultPort;
  const run = async (...methods: ("server.start" | "server.stop")[]) => {
    setWorking(true);
    await attempt(async () => {
      for (const method of methods) await call(method, { path });
    });
    setWorking(false);
  };
  return (
    <Card className="flex flex-col gap-2.5 p-3.5">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold text-[15px]">{t("server")}</h2>
        <Chip tone={server ? "passed" : "neutral"}>
          {t(server ? "running" : "stopped")}
        </Chip>
        <span className="flex-1" />
        {server ? (
          <Button disabled={working} onClick={() => run("server.stop")}>
            <Square size={13} aria-hidden />
            {t("stop")}
          </Button>
        ) : (
          <Button
            look="primary"
            disabled={working}
            onClick={() => run("server.start")}
          >
            <Play size={13} aria-hidden />
            {t("start")}
          </Button>
        )}
      </div>
      {server ? (
        <>
          <div className="flex items-center gap-2">
            <code className="select-text rounded bg-track px-2 py-1 font-mono text-[15px]">
              {server.url}
            </code>
            <CopyButton text={server.url} label={t("copyUrl")} />
          </div>
          <p className="text-muted text-xs">{t("serverHelp")}</p>
        </>
      ) : (
        <p className="text-soft">{t("serverStoppedHelp", { port })}</p>
      )}
      {server && server.port !== port && (
        <Notice
          tone="warning"
          title={t("needsRestart", { port, current: server.port })}
        >
          <Button
            size="small"
            className="self-start"
            disabled={working}
            onClick={() => run("server.stop", "server.start")}
          >
            <RotateCw size={13} aria-hidden />
            {t("restart")}
          </Button>
        </Notice>
      )}
    </Card>
  );
}

function DetailsCard() {
  const { t } = useTranslation(["projects", "settings"]);
  const { path, project, mocks } = useProject();
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const checks = useChecks();
  const { go } = useNavigation();
  const change = (changes: { name: string } | { port: number }) =>
    attempt(() => call("project.update", { path, changes }));
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <div className="flex items-baseline gap-2">
        <h2 className="font-semibold text-[15px]">{t("about")}</h2>
        <span className="text-muted text-xs">{t("settings:savedAtOnce")}</span>
      </div>
      <Field label={t("name")}>
        <SavedInput
          aria-label={t("name")}
          className="max-w-[320px]"
          value={project.name}
          check={checks.required}
          onSave={(name) => change({ name })}
        />
      </Field>
      <Field label={t("port")} help={t("portHelp")}>
        <SavedInput
          aria-label={t("port")}
          inputMode="numeric"
          className="max-w-[110px] font-mono"
          value={String(project.port ?? defaultPort)}
          check={checks.port}
          onSave={(port) => change({ port: Number(port) })}
        />
      </Field>
      <Field label={t("folder")}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="select-text font-mono text-xs [overflow-wrap:anywhere]">
            {path}
          </span>
          <Button
            size="small"
            onClick={() => attempt(() => platform.showInFolder(path))}
          >
            {t("showFolder")}
          </Button>
        </div>
      </Field>
      <Field label={t("content")}>
        <div className="flex items-center gap-2">
          {t("mockCount", { count: mocks.length })}
          <Button size="small" onClick={() => go({ name: "mocks" })}>
            {t("seeMocks")}
          </Button>
        </div>
      </Field>
    </Card>
  );
}

export function ProjectPage() {
  const { t } = useTranslation(["projects", "common"]);
  const { path, project, problems, warnings } = useProject();
  const { removeProject } = useAppState();
  const call = useCall();
  const attempt = useAttempt();
  const [removing, setRemoving] = useState(false);
  const close = () => setRemoving(false);
  const remove = () =>
    attempt(async () => {
      await call("project.close", { path });
      removeProject(path);
    });
  return (
    <>
      <PageHeader title={project.name}>
        <Button look="danger" onClick={() => setRemoving(true)}>
          {t("removeFromList")}
        </Button>
      </PageHeader>
      {problems.length > 0 && (
        <Notice tone="failed" title={t("problems")}>
          <ProblemList problems={problems} />
        </Notice>
      )}
      <ServerCard />
      <DetailsCard />
      {warnings.length > 0 && (
        <Notice tone="warning" title={t("warnings")}>
          <ProblemList problems={warnings} />
        </Notice>
      )}
      {removing && (
        <Dialog
          title={t("removeFromList")}
          onClose={close}
          footer={
            <>
              <Button onClick={close}>{t("common:cancel")}</Button>
              <Button look="danger" onClick={remove}>
                {t("removeFromList")}
              </Button>
            </>
          }
        >
          <p>{t("removeHelp")}</p>
        </Dialog>
      )}
    </>
  );
}
