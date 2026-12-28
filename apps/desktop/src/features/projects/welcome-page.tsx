import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { useConnectServer } from "../servers/connect-server.js";
import { useCreateProject } from "./create-project-dialog.js";
import { useOpenProject } from "./open-project.js";

export function WelcomePage() {
  const { t } = useTranslation(["projects", "servers"]);
  const { saved, openProject } = useAppState();
  const create = useCreateProject();
  const openExisting = useOpenProject();
  const connect = useConnectServer();
  return (
    <>
      <EmptyCard
        title={t("welcome")}
        actions={
          <>
            <Button look="primary" onClick={() => create()}>
              {t("create")}
            </Button>
            <Button onClick={openExisting}>{t("openExisting")}</Button>
            <Button onClick={() => connect()}>{t("servers:connect")}</Button>
          </>
        }
      >
        {t("welcomeHelp")}
      </EmptyCard>
      {saved.projects.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h2 className="font-semibold">{t("recent")}</h2>
          <ul className="flex flex-col gap-1">
            {saved.projects.map((project) => (
              <li key={project.path} className="flex items-baseline gap-2">
                <LinkButton onClick={() => openProject(project)}>
                  {project.name}
                </LinkButton>
                <span className="truncate font-mono text-muted text-xs">
                  {project.path}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
