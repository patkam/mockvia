import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { conditionsOfMatcher, type MatcherDraft } from "../../model/draft.js";
import { sentenceOf, type Words } from "../../model/sentence.js";

export function useWords(): Words {
  const { t } = useTranslation("flow");
  return useCallback(
    (phrase, values) =>
      t(`sentence.${phrase}`, { name: "", value: "", key: "", ...values }),
    [t],
  );
}

export function useSentence(): (matcher: MatcherDraft) => string {
  const { t } = useTranslation("flow");
  const words = useWords();
  return (matcher) => {
    const conditions = sentenceOf(conditionsOfMatcher(matcher), words);
    return matcher.when ? t("whenConnect", { conditions }) : conditions;
  };
}
