import type { MockFile, MockResponse } from "@mockvia/schema";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../app/language.js";
import type { ResponseDraft } from "../../model/draft.js";
import { messageFile, messagesSummary } from "../../model/messages.js";
import { useKind } from "./kind-context.js";

export function useResponseName() {
  const language = useLanguage();
  return ({ id, label }: Pick<ResponseDraft, "id" | "label">) =>
    label[language] ?? label.th ?? label.en ?? id;
}

function useMessagesText() {
  const { t } = useTranslation("editor");
  return (messages: NonNullable<MockResponse["messages"]>) => {
    const { kind, count } = messagesSummary(messages);
    return t(`messagesSummary.${kind}`, { count });
  };
}

export function useStatusOf() {
  const { t } = useTranslation("editor");
  const isWebsocket = useKind() === "websocket";
  const messagesText = useMessagesText();
  return ({
    status,
    resource,
    messages,
  }: Pick<ResponseDraft, "status" | "resource" | "messages">) => {
    if (isWebsocket) return messagesText(messages.map(messageFile));
    return resource === "" ? status || "200" : t("resourceData");
  };
}

export function useResponseNames() {
  const nameOf = useResponseName();
  const { t } = useTranslation("editor");
  const messagesText = useMessagesText();
  return ({ websocket, responses }: MockFile) =>
    Object.entries(responses).map(
      ([id, { label = {}, status = 200, resource, messages = [] }]) => ({
        id,
        status: websocket
          ? messagesText(messages)
          : resource
            ? t("resourceData")
            : String(status),
        name: nameOf({ id, label }),
      }),
    );
}
