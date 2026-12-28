import type { MockFile } from "@mockvia/schema";
import { Send } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useLog } from "../../app/log.js";
import { useProject, useReadOnly } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Select } from "../../components/ui/select.js";
import {
  messageFile,
  messageProblems,
  newMessage,
} from "../../model/messages.js";
import { isOpenSocket } from "../../model/sockets.js";
import { MessageFields } from "./message-editor.js";
import { useResponseNames } from "./response-name.js";

const everyOne = "all";
const written = "(written)";

export function SendMessage({
  mock,
  connection,
}: {
  mock: MockFile;
  connection: number | null;
}) {
  const { t } = useTranslation("test");
  const { path } = useProject();
  const isReadOnly = useReadOnly();
  const call = useCall();
  const attempt = useAttempt();
  const names = useResponseNames()(mock);
  const [message, setMessage] = useState(newMessage);
  const [chosen, setChosen] = useState(written);
  const [sent, setSent] = useState<number>();
  const isWritten = !Object.hasOwn(mock.responses, chosen);
  const isWrong = isWritten && messageProblems(message).length > 0;
  const send = () =>
    attempt(async () => {
      setSent(undefined);
      const targets = await call("socket.send", {
        path,
        mock: mock.id,
        connection,
        message: isWritten ? messageFile(message) : { response: chosen },
      });
      setSent(targets.length);
    });
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Select
        label={t("send.what")}
        className="w-full"
        value={isWritten ? written : chosen}
        options={[
          { value: written, label: t("send.written") },
          ...names.map(({ id, name, status }) => ({
            value: id,
            label: `${name} (${status})`,
          })),
        ]}
        onChange={setChosen}
      />
      {isWritten && (
        <MessageFields
          label={t("send.message")}
          message={message}
          onChange={setMessage}
        />
      )}
      <div className="flex items-center gap-2">
        <Button
          size="small"
          look="primary"
          disabled={isReadOnly || isWrong}
          onClick={send}
        >
          <Send size={13} aria-hidden />
          {t("send.action")}
        </Button>
        {sent !== undefined && (
          <span role="status" className="text-soft text-xs">
            {t("send.sent", { count: sent })}
          </span>
        )}
      </div>
    </div>
  );
}

export function SendCard({ mock }: { mock: MockFile }) {
  const { t } = useTranslation("test");
  const { path } = useProject();
  const language = useLanguage();
  const [chosen, setChosen] = useState(everyOne);
  const { data: entries = [] } = useLog(path);
  const open = entries.filter(
    (entry) => entry.mock === mock.id && isOpenSocket(entry),
  );
  const time = new Intl.DateTimeFormat(language, { timeStyle: "medium" });
  const target = open.find(({ id }) => String(id) === chosen);
  return (
    <Card
      aria-label={t("send.title")}
      className="flex min-w-0 flex-col gap-2.5 p-3"
    >
      <h2 className="font-semibold">{t("send.title")}</h2>
      {open.length === 0 ? (
        <p className="text-soft">{t("send.none")}</p>
      ) : (
        <>
          <Select
            label={t("send.to")}
            className="w-full"
            value={target ? chosen : everyOne}
            options={[
              { value: everyOne, label: t("send.all", { count: open.length }) },
              ...open.map(({ id, time: opened, url }) => ({
                value: String(id),
                label: `${time.format(new Date(opened))} ${url}`,
              })),
            ]}
            onChange={setChosen}
          />
          <SendMessage mock={mock} connection={target?.id ?? null} />
        </>
      )}
    </Card>
  );
}
