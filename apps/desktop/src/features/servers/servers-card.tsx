import { isRemote } from "@mockvia/protocol";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { useConnectServer } from "./connect-server.js";
import { RemoveServerButton } from "./remove-server.js";

export function ServersCard() {
  const { t } = useTranslation("servers");
  const { saved, openProject } = useAppState();
  const { go } = useNavigation();
  const connect = useConnectServer();
  const servers = saved.projects.filter(({ path }) => isRemote(path));
  return (
    <Card aria-label={t("servers")} className="flex flex-col gap-2.5 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[15px]">{t("servers")}</h2>
        <Button onClick={() => connect()}>
          <Plus size={14} aria-hidden />
          {t("connect")}
        </Button>
      </div>
      <p className="max-w-[640px] text-muted text-xs">{t("serversHelp")}</p>
      {servers.length === 0 ? (
        <p className="text-soft">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {servers.map((server) => {
            const { path, name } = server;
            return (
              <li key={path} className="flex flex-wrap items-center gap-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{name}</span>
                  <span className="block truncate font-mono text-muted text-xs">
                    {path}
                  </span>
                </span>
                <Button
                  size="small"
                  aria-label={t("openName", { name })}
                  onClick={() => {
                    openProject(server);
                    go({ name: "project" });
                  }}
                >
                  {t("open")}
                </Button>
                <Button
                  size="small"
                  aria-label={t("changeTokenOf", { name })}
                  onClick={() => connect(path)}
                >
                  {t("changeToken")}
                </Button>
                <RemoveServerButton url={path} name={name} size="small" />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
