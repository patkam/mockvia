import { type BrokenProject, isRemote } from "@mockvia/protocol";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { ProjectContext } from "../../app/project.js";
import { baseName, parentOf } from "../../app/saved-state.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { ReconnectServer, ServerTrouble } from "../servers/server-trouble.js";
import { useCreateProject } from "./create-project-dialog.js";
import { BrokenProjectText, useOpenProject } from "./open-project.js";

const brokenRefreshMs = 2000;

function UnreadableProject({ project }: { project: BrokenProject }) {
  const { t } = useTranslation("projects");
  const { removeProject } = useAppState();
  const create = useCreateProject();
  const openExisting = useOpenProject();
  const { path, state } = project;
  return (
    <EmptyCard
      title={t(`states.${state}`)}
      actions={
        <>
          <Button look="primary" onClick={openExisting}>
            {t("chooseAnother")}
          </Button>
          {state === "noConfig" && (
            <Button
              onClick={() =>
                create({ name: baseName(path), location: parentOf(path) })
              }
            >
              {t("createHere")}
            </Button>
          )}
          <Button look="danger" onClick={() => removeProject(path)}>
            {t("removeFromList")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <BrokenProjectText project={project} />
      </div>
    </EmptyCard>
  );
}

export function ProjectStatePage({
  path,
  children,
}: {
  path: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { renameProject } = useAppState();
  const { data, error } = useProjectQuery(
    "project.read",
    { path },
    {
      refetchInterval: ({ state }) =>
        state.data?.state === "ready" ? false : brokenRefreshMs,
    },
  );
  const name = data?.state === "ready" ? data.project.name : undefined;
  useEffect(() => {
    if (name !== undefined) renameProject(path, name);
  }, [name, path, renameProject]);
  if (error) return <FailureText error={error} />;
  if (!data) return <p role="status">{t("loading")}</p>;
  if (data.state === "ready") {
    return <ProjectContext value={data}>{children}</ProjectContext>;
  }
  if (data.state === "notConnected") return <ReconnectServer url={path} />;
  return isRemote(path) ? (
    <ServerTrouble project={data} />
  ) : (
    <UnreadableProject project={data} />
  );
}
