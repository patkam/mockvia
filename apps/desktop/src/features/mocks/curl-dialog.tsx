import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, TextArea } from "../../components/ui/input.js";
import { type CurlRequest, parseCurl } from "../../model/curl.js";

export function CurlDialog({
  title,
  action,
  onClose,
  onRead,
}: {
  title: string;
  action: string;
  onClose(): void;
  onRead(request: CurlRequest): void;
}) {
  const { t } = useTranslation(["mocks", "common"]);
  const id = useId();
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const request = parseCurl(text);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            onClick={() => {
              setTried(true);
              if (!request) return;
              onClose();
              onRead(request);
            }}
          >
            {action}
          </Button>
        </>
      }
    >
      <label htmlFor={id}>{t("curlHelp")}</label>
      <TextArea
        id={id}
        autoFocus
        rows={8}
        className="font-mono"
        placeholder="curl 'https://api.example.com/orders?page=1'"
        value={text}
        onChange={({ target }) => setText(target.value)}
      />
      {tried && !request && <FieldProblem>{t("notCurl")}</FieldProblem>}
    </Dialog>
  );
}
