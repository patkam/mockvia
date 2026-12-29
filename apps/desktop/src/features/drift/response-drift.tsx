import type { MockFile } from "@mockvia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { type Drift, sideOf, useTimeText } from "./drifts.js";
import { FixDialog, type FixWay } from "./fix-dialog.js";

const tones = {
  same: "passed",
  changed: "warning",
  unchecked: "neutral",
} as const;

function Changes({
  drift: { response, check },
  side,
}: {
  drift: Drift;
  side: ReturnType<typeof sideOf>;
}) {
  const { t } = useTranslation("drift");
  return (
    <Table aria-label={`${response} ${t(`sides.${side}`)}`}>
      <thead>
        <tr>
          <HeadCell>{t("field")}</HeadCell>
          <HeadCell>{t("inMock")}</HeadCell>
          <HeadCell>{t(`sides.${side}`)}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {check.changes.map(({ kind, path, mock, real, isOptional }) => (
          <tr key={`${kind} ${path}`}>
            <Cell className="font-mono text-xs [overflow-wrap:anywhere]">
              {path || <span className="font-sans">{t("wholeBody")}</span>}{" "}
              {isOptional && <Chip>{t("optional")}</Chip>}
            </Cell>
            <Cell className="text-xs">
              {kind === "added" ? (
                <Chip tone="failed">{t("missing")}</Chip>
              ) : (
                <code className="font-mono">{mock}</code>
              )}
            </Cell>
            <Cell className="text-xs">
              {kind === "removed" ? (
                <Chip tone="failed">{t("missing")}</Chip>
              ) : (
                <code className="font-mono">{real}</code>
              )}
            </Cell>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function ResponseDrift({
  drift,
  mock,
}: {
  drift: Drift;
  mock: MockFile;
}) {
  const { t } = useTranslation("drift");
  const timeText = useTimeText();
  const side = sideOf(drift.against, mock);
  const [fixing, setFixing] = useState<FixWay>();
  const { response, against, check } = drift;
  const { result, reason, changes, checkedAt } = check;
  const canFill = changes.some(({ kind }) => kind === "added");
  const canReplace =
    changes.length > 0 || (result === "changed" && against === "live");
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Chip tone={tones[result]}>{t(`results.${result}`)}</Chip>
        <span className="font-mono">{response}</span>
        <span className="text-muted">
          {`${t(`sides.${side}`)} · ${t("lastCheck", { time: timeText(checkedAt) })}`}
        </span>
      </div>
      {reason !== undefined && (
        <p className="text-soft text-xs">
          <EngineText text={reason} />
        </p>
      )}
      {changes.length > 0 && <Changes drift={drift} side={side} />}
      {changes.length > 0 && result === "same" && (
        <p className="text-muted text-xs">{t("optionalOnly")}</p>
      )}
      {canReplace && (
        <div className="flex gap-1.5">
          {canFill && (
            <Button size="small" onClick={() => setFixing("fill")}>
              {t("fill")}
            </Button>
          )}
          <Button size="small" onClick={() => setFixing("replace")}>
            {t(`replace.${side}`)}
          </Button>
        </div>
      )}
      {fixing && (
        <FixDialog
          drift={drift}
          mock={mock}
          way={fixing}
          onClose={() => setFixing(undefined)}
        />
      )}
    </li>
  );
}
