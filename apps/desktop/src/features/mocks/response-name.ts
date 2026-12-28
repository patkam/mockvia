import type { MockFile } from "@mockvia/schema";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../app/language.js";
import type { ResponseDraft } from "../../model/draft.js";

export function useResponseName() {
  const language = useLanguage();
  return ({ id, label }: Pick<ResponseDraft, "id" | "label">) =>
    label[language] ?? label.th ?? label.en ?? id;
}

export function useStatusOf() {
  const { t } = useTranslation("editor");
  return ({ status, resource }: Pick<ResponseDraft, "status" | "resource">) =>
    resource === "" ? status || "200" : t("resourceData");
}

export function useResponseNames() {
  const nameOf = useResponseName();
  const statusOf = useStatusOf();
  return ({ responses }: MockFile) =>
    Object.entries(responses).map(
      ([id, { label = {}, status = 200, resource = "" }]) => ({
        id,
        status: statusOf({ status: String(status), resource }),
        name: nameOf({ id, label }),
      }),
    );
}
