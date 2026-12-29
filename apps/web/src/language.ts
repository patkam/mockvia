import { createContext, useContext } from "react";
import en from "./messages/en/site.json";
import th from "./messages/th/site.json";

export const languages = ["th", "en"] as const;
export type Language = (typeof languages)[number];
export type Messages = typeof th;

export const messages: Record<Language, Messages> = { th, en };
export const nameOf: Record<Language, string> = { th: "ไทย", en: "English" };
export const homeOf: Record<Language, string> = { th: "/", en: "/en/" };

export const LanguageContext = createContext<Language>("th");

export function useSite() {
  const language = useContext(LanguageContext);
  return { language, text: messages[language] };
}
