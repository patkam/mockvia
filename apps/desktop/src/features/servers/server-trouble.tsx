import type { BrokenProject } from "@mockvia/protocol";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall, useEngine } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { useConnectServer } from "./connect-server.js";
import { RemoveServerButton } from "./remove-server.js";

export function ReconnectServer({ url }: { url: string }) {
  const { t } = useTranslation("projects");
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const queries = useQueryClient();
  const { status } = useEngine();

  // biome-ignore lint/correctness/useExhaustiveDependencies: each engine needs the token once
  useEffect(() => {
    if (status.phase !== "ready") return;
    void attempt(async () => {
      const token = await platform.readToken(url);
      await call("remote.open", { path: url, token });
      await queries.invalidateQueries({ queryKey: [url] });
    });
  }, [status, url]);

  return <p role="status">{t("states.notConnected")}</p>;
}

export function ServerTrouble({ project }: { project: BrokenProject }) {
  const { t } = useTranslation(["projects", "servers"]);
  const { current } = useAppState();
  const connect = useConnectServer();
  const { path, state } = project;
  return (
    <EmptyCard
      title={t(`states.${state}`)}
      actions={
        <>
          {state === "unauthorized" && (
            <Button look="primary" onClick={() => connect(path)}>
              {t("servers:changeToken")}
            </Button>
          )}
          <RemoveServerButton url={path} name={current?.name ?? path} />
        </>
      }
    >
      <p className="select-text font-mono text-xs [overflow-wrap:anywhere]">
        {path}
      </p>
      <p>{t(`stateHelp.${state}`)}</p>
    </EmptyCard>
  );
}
