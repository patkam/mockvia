import type { MockFile, MockResponse } from "@mockvia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Tick } from "../../components/ui/tick.js";
import { BodyText } from "../mocks/test-panel.js";
import type { Drift } from "./drifts.js";

export type FixWay = "fill" | "replace";

function BodySide({ title, body }: { title: string; body: unknown }) {
  const { t } = useTranslation("drift");
  const text =
    typeof body === "string" ? body : JSON.stringify(body, undefined, 2);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h3 className="text-muted text-xs">{title}</h3>
      {text === undefined ? (
        <p className="text-soft text-xs">{t("noBody")}</p>
      ) : (
        <BodyText label={title} text={text} />
      )}
    </div>
  );
}

export function FixDialog({
  drift: { mock: id, response, against },
  mock,
  way,
  onClose,
}: {
  drift: Drift;
  mock: MockFile;
  way: FixWay;
  onClose(): void;
}) {
  const { t } = useTranslation(["drift", "common"]);
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const [keepSecrets, setKeepSecrets] = useState(false);
  const [saving, setSaving] = useState(false);
  const { data, error } = useProjectQuery("drift.propose", {
    path,
    mock: id,
    response,
    against,
    way,
    keepSecrets,
  });
  const now = mock.responses[response] as MockResponse;
  const next = data?.mock.responses[response];
  const { status: from = 200 } = now;
  const { status: to = 200 } = next ?? now;
  const places = data?.secrets.map(({ place }) => place).join(", ");
  const save = async () => {
    if (!data) return;
    setSaving(true);
    const isSaved = await attempt(async () => {
      await call("mock.save", { path, mock: data.mock, base: mock });
      await call("drift.check", { path, against, mock: id });
    });
    setSaving(false);
    if (isSaved) onClose();
  };
  return (
    <Dialog
      size="wide"
      title={t(`fixTitle.${way}`, { response })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" disabled={!data || saving} onClick={save}>
            {t("common:save")}
          </Button>
        </>
      }
    >
      {error ? (
        <FailureText error={error} />
      ) : !next ? (
        <p>{t("loadingFix")}</p>
      ) : (
        <>
          {from !== to && <p>{t("statusChange", { from, to })}</p>}
          <div className="grid grid-cols-2 gap-3">
            <BodySide title={t("before")} body={now.body} />
            <BodySide title={t("after")} body={next.body} />
          </div>
        </>
      )}
      {places !== undefined && places !== "" && (
        <Notice
          tone="warning"
          title={t(keepSecrets ? "exposed" : "hidden", { places })}
        >
          <Tick
            label={t("hide")}
            checked={!keepSecrets}
            onChange={(isHidden) => setKeepSecrets(!isHidden)}
          />
        </Notice>
      )}
    </Dialog>
  );
}
