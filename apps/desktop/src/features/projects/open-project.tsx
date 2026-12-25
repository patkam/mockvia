import type { BrokenProject } from "@mockvia/protocol";
import { createContext, type ReactNode, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { baseName, parentOf } from "../../app/saved-state.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { useCreateProject } from "./create-project-dialog.js";

const OpenProjectContext = createContext<(() => void) | undefined>(undefined);

export function BrokenProjectText({ project }: { project: BrokenProject }) {
  const { t } = useTranslation("projects");
  return (
    <>
      <p className="select-text font-mono text-xs [overflow-wrap:anywhere]">
        {project.path}
      </p>
      <p>{t(`stateHelp.${project.state}`)}</p>
      {project.problems.length > 0 && (
        <ProblemList problems={project.problems} />
      )}
    </>
  );
}

export function OpenProjectProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["projects", "common"]);
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const create = useCreateProject();
  const { openProject } = useAppState();
  const { go } = useNavigation();
  const [refused, setRefused] = useState<BrokenProject>();
  const close = () => setRefused(undefined);
  const choose = () =>
    void attempt(async () => {
      const path = await platform.pickFolder(t("openExisting"));
      if (path === undefined) return;
      const opened = await call("project.read", { path });
      if (opened.state !== "ready") {
        setRefused(opened);
        return;
      }
      close();
      openProject({ path, name: opened.project.name });
      go({ name: "project" });
    });
  return (
    <OpenProjectContext value={choose}>
      {children}
      {refused && (
        <Dialog
          title={t(`states.${refused.state}`)}
          onClose={close}
          footer={
            <>
              <Button onClick={close}>{t("common:cancel")}</Button>
              {refused.state === "noConfig" && (
                <Button
                  onClick={() => {
                    close();
                    create({
                      name: baseName(refused.path),
                      location: parentOf(refused.path),
                    });
                  }}
                >
                  {t("createHere")}
                </Button>
              )}
              <Button look="primary" onClick={choose}>
                {t("chooseAnother")}
              </Button>
            </>
          }
        >
          <BrokenProjectText project={refused} />
        </Dialog>
      )}
    </OpenProjectContext>
  );
}

export function useOpenProject(): () => void {
  const open = useContext(OpenProjectContext);
  if (!open) throw new Error("no open project provider");
  return open;
}
