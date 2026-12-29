import type { Language } from "./language";

const locales: Record<Language, string> = {
  th: "th-TH-u-ca-gregory",
  en: "en-GB",
};

export const showDate = (date: string, language: Language) =>
  new Intl.DateTimeFormat(locales[language], {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(date));
