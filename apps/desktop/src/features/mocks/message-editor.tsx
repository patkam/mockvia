import { templateProblem } from "@mockvia/schema";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { Select } from "../../components/ui/select.js";
import { moved } from "../../model/changes.js";
import {
  endsConnection,
  type MessageDraft,
  type MessageKind,
  messageKinds,
  messageProblems,
  newMessage,
} from "../../model/messages.js";
import type { Suggestion } from "../../model/suggestions.js";

interface MessageFieldsProps {
  label: string;
  message: MessageDraft;
  suggestions?: readonly Suggestion[];
  onChange(message: MessageDraft): void;
}

function withKind(message: MessageDraft, kind: MessageKind): MessageDraft {
  const isBlank = kind === "json" && message.body.trim() === "";
  return { ...message, kind, body: isBlank ? "{}" : message.body };
}

export function MessageFields({
  label,
  message,
  suggestions = [],
  onChange,
  before,
  after,
}: MessageFieldsProps & { before?: ReactNode; after?: ReactNode }) {
  const { t } = useTranslation("editor");
  const { kind, body, code, reason } = message;
  const change = (next: Partial<MessageDraft>) =>
    onChange({ ...message, ...next });
  const problems = messageProblems(message).filter((code) => code !== "json");
  const template = kind === "text" ? templateProblem(body) : undefined;
  return (
    <fieldset
      aria-label={label}
      className="flex min-w-0 flex-col gap-1.5 rounded border border-line p-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {before}
        <Select<MessageKind>
          label={t("messageKindOf", { message: label })}
          className="w-[190px]"
          value={kind}
          options={messageKinds.map((value) => ({
            value,
            label: t(`messageKinds.${value}`),
          }))}
          onChange={(next) => onChange(withKind(message, next))}
        />
        {after}
      </div>
      {kind === "json" && (
        <JsonEditor
          label={label}
          value={body}
          templates
          suggestions={suggestions}
          minLines={3}
          onChange={(next) => change({ body: next })}
        />
      )}
      {kind === "text" && (
        <TextArea
          aria-label={label}
          rows={3}
          className="font-mono"
          value={body}
          onChange={({ target }) => change({ body: target.value })}
        />
      )}
      {kind === "close" && (
        <div className="flex flex-wrap gap-1.5">
          <Input
            aria-label={t("closeCodeOf", { message: label })}
            className="max-w-[90px] font-mono"
            inputMode="numeric"
            placeholder="1000"
            value={code}
            aria-invalid={problems.includes("closeCode")}
            onChange={({ target }) => change({ code: target.value })}
          />
          <Input
            aria-label={t("closeReasonOf", { message: label })}
            className="max-w-[320px]"
            placeholder={t("closeReasonHint")}
            value={reason}
            aria-invalid={problems.includes("closeReason")}
            onChange={({ target }) => change({ reason: target.value })}
          />
        </div>
      )}
      {endsConnection(kind) && (
        <p className="text-muted text-xs">
          {t(`messageHelp.${kind as "close" | "reset" | "timeout"}`)}
        </p>
      )}
      {template && (
        <FieldProblem>
          <EngineText text={template} />
        </FieldProblem>
      )}
      {problems.map((problem) => (
        <FieldProblem key={problem}>{t(`problems.${problem}`)}</FieldProblem>
      ))}
    </fieldset>
  );
}

function withAdded(messages: readonly MessageDraft[]): MessageDraft[] {
  const last = messages.at(-1);
  const at = last && endsConnection(last.kind) ? -1 : messages.length;
  return messages.toSpliced(at, 0, newMessage(messages.length > 0 ? "0" : ""));
}

export function MessageList({
  messages,
  suggestions,
  onChange,
}: {
  messages: readonly MessageDraft[];
  suggestions: readonly Suggestion[];
  onChange(messages: MessageDraft[]): void;
}) {
  const { t } = useTranslation("editor");
  const end = messages.findIndex(({ kind }) => endsConnection(kind));
  return (
    <>
      <p className="text-muted text-xs">{t("messagesHelp", { open: "{{" })}</p>
      {messages.map((message, index) => {
        const label = t("message", { position: index + 1 });
        const isLate = end >= 0 && index === end + 1;
        return (
          <div key={message.key}>
            <MessageFields
              label={label}
              message={message}
              suggestions={suggestions}
              onChange={(next) => onChange(messages.with(index, next))}
              before={
                <>
                  <span className="text-muted text-xs">{t("wait")}</span>
                  <Input
                    aria-label={t("waitOf", { message: label })}
                    className="max-w-[80px] font-mono"
                    inputMode="numeric"
                    placeholder="0"
                    value={message.delayMs}
                    onChange={({ target }) =>
                      onChange(
                        messages.with(index, {
                          ...message,
                          delayMs: target.value,
                        }),
                      )
                    }
                  />
                  <span className="text-muted text-xs">{t("thenSend")}</span>
                </>
              }
              after={
                <>
                  <span className="flex-1" />
                  <Button
                    look="quiet"
                    size="small"
                    className="px-1"
                    disabled={index === 0}
                    aria-label={t("moveMessageUp", { message: label })}
                    onClick={() => onChange(moved(messages, index, index - 1))}
                  >
                    <ArrowUp size={13} aria-hidden />
                  </Button>
                  <Button
                    look="quiet"
                    size="small"
                    className="px-1"
                    disabled={index === messages.length - 1}
                    aria-label={t("moveMessageDown", { message: label })}
                    onClick={() => onChange(moved(messages, index, index + 1))}
                  >
                    <ArrowDown size={13} aria-hidden />
                  </Button>
                  <Button
                    look="quiet"
                    size="small"
                    className="px-1"
                    aria-label={t("removeMessage", { message: label })}
                    onClick={() =>
                      onChange(messages.filter((other) => other !== message))
                    }
                  >
                    <X size={13} aria-hidden />
                  </Button>
                </>
              }
            />
            {isLate && <FieldProblem>{t("problems.afterEnd")}</FieldProblem>}
          </div>
        );
      })}
      <Button
        size="small"
        className="self-start"
        onClick={() => onChange(withAdded(messages))}
      >
        <Plus size={13} aria-hidden />
        {t("addMessage")}
      </Button>
    </>
  );
}
