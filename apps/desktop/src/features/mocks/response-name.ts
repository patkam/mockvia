import type { MockFile } from "@mockvia/schema";
import { useLanguage } from "../../app/language.js";
import type { ResponseDraft } from "../../model/draft.js";

export function useResponseName() {
  const language = useLanguage();
  return ({ id, label }: Pick<ResponseDraft, "id" | "label">) =>
    label[language] ?? label.th ?? label.en ?? id;
}

export function useResponseNames() {
  const nameOf = useResponseName();
  return ({ responses }: MockFile) =>
    Object.entries(responses).map(([id, { label = {}, status = 200 }]) => ({
      id,
      status,
      name: nameOf({ id, label }),
    }));
}
