import { english } from "./english.js";

export const languages = ["th", "en"] as const;

export type Language = (typeof languages)[number];

interface Template {
  isSuffix: boolean;
  pattern: RegExp;
  text: string;
  weight: number;
}

const thai = /\p{Script=Thai}/u;
const prefixed = /^((?:preset |store )?"[^"]*":? )(.+)$/su;
const special = /[.*+?^${}()|[\]\\/]/g;

const templates = Object.entries(english)
  .map(([key, text]): Template => {
    const isSuffix = key.startsWith(" ");
    const literals = key.split(/\{\d\}/);
    const body = literals
      .map((literal) => literal.replace(special, "\\$&"))
      .join("(.*?)");
    return {
      isSuffix,
      pattern: new RegExp(`^${isSuffix ? "(.*?)" : ""}${body}$`, "su"),
      text,
      weight: literals.join("").length,
    };
  })
  .sort(
    (left, right) =>
      Number(left.isSuffix) - Number(right.isSuffix) ||
      right.weight - left.weight,
  );

function toEnglish(message: string): string {
  if (!thai.test(message)) return message;
  for (const { isSuffix, pattern, text } of templates) {
    const values = pattern.exec(message)?.slice(1);
    if (values) {
      const before = isSuffix ? toEnglish(values.shift() as string) : "";
      return `${before}${text.replace(/\{(\d)\}/g, (_slot, index: string) =>
        toEnglish(values[Number(index)] as string),
      )}`;
    }
  }
  const [, prefix, rest] = prefixed.exec(message) ?? [];
  return prefix && rest ? `${prefix}${toEnglish(rest)}` : message;
}

export function translate(message: string, language: Language): string {
  return language === "th" ? message : toEnglish(message);
}
