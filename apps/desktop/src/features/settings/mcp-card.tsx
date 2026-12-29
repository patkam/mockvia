import type { ParamsOf } from "@mockvia/protocol";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useProjectQuery } from "../../app/engine.js";
import { useProject } from "../../app/project.js";
import { Card } from "../../components/ui/card.js";
import { CopyButton } from "../../components/ui/copy-button.js";
import { Field } from "../../components/ui/field.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Tick } from "../../components/ui/tick.js";

type Client = ParamsOf<"mcp.setup">["client"];

const clients: readonly Client[] = ["claude-desktop", "claude-code"];
const temporaryPlace = /\/AppTranslocation\/|\/Volumes\/Mockvia/;

export function McpCard() {
  const { t } = useTranslation("settings");
  const { path } = useProject();
  const [client, setClient] = useState<Client>("claude-desktop");
  const [isReadOnly, setReadOnly] = useState(false);
  const { data } = useProjectQuery("mcp.setup", { path, client, isReadOnly });
  const isTemporary = data !== undefined && temporaryPlace.test(data.text);
  return (
    <Card aria-label={t("mcp.title")} className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold text-[15px]">{t("mcp.title")}</h2>
      <p className="max-w-[640px] text-muted text-xs">{t("mcp.help")}</p>
      <Field label={t("mcp.client")}>
        <Segmented
          label={t("mcp.client")}
          value={client}
          options={clients.map((value) => ({
            value,
            label: t(`mcp.clients.${value}`),
          }))}
          onChange={setClient}
        />
      </Field>
      <div>
        <Tick
          label={t("mcp.readOnly")}
          checked={isReadOnly}
          onChange={setReadOnly}
        />
        <p className="pl-5 text-muted text-xs">{t("mcp.readOnlyHelp")}</p>
      </div>
      {isTemporary && <p>{t("mcp.moveFirst")}</p>}
      {data !== undefined && !isTemporary && (
        <div className="flex flex-col items-start gap-1.5">
          <pre className="max-w-full select-text whitespace-pre-wrap rounded border border-line bg-faint p-2 font-mono text-xs [overflow-wrap:anywhere]">
            {data.text}
          </pre>
          <CopyButton text={data.text} label={t("mcp.copy")} />
          <p className="max-w-[640px] text-muted text-xs">
            {t(`mcp.where.${client}`)}
          </p>
        </div>
      )}
    </Card>
  );
}
