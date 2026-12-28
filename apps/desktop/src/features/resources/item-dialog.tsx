import { isStateItem, type StateItem } from "@mockvia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FailureText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { readJson, writeJson } from "../../model/json-text.js";

export function ItemDialog({
  title,
  item,
  onSave,
  onClose,
}: {
  title: string;
  item: StateItem;
  onSave(item: StateItem): Promise<unknown>;
  onClose(): void;
}) {
  const { t } = useTranslation(["resources", "common"]);
  const [text, setText] = useState(() => writeJson(item));
  const [failure, setFailure] = useState<{ error: unknown }>();
  const read = readJson(text);
  const isObject = read.ok && isStateItem(read.value);
  const isBig = read.ok && read.lossy;
  const save = async () => {
    if (!read.ok || !isStateItem(read.value)) return;
    setFailure(undefined);
    try {
      await onSave(read.value);
      onClose();
    } catch (error) {
      setFailure({ error });
    }
  };
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" disabled={!isObject || isBig} onClick={save}>
            {t("common:save")}
          </Button>
        </>
      }
    >
      <p className="text-muted text-xs">{t("itemHelp")}</p>
      <JsonEditor
        label={t("item")}
        value={text}
        onChange={setText}
        minLines={8}
      />
      {read.ok && !isObject && <FieldProblem>{t("notObject")}</FieldProblem>}
      {isBig && <FieldProblem>{t("bigNumber")}</FieldProblem>}
      {failure && (
        <Notice tone="failed" title={t("cannotSave")}>
          <FailureText error={failure.error} />
        </Notice>
      )}
    </Dialog>
  );
}
