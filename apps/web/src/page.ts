import { homeOf, type Language } from "./language";

export interface ManualLink {
  name: string;
  label: string;
  description: string;
}

export interface ManualSection {
  title: string;
  links: ManualLink[];
}

export interface Release {
  version: string;
  date: string;
  html?: string;
}

export interface Command {
  html?: string;
}

export type Page =
  | { kind: "home" }
  | { kind: "overview"; title: string; lead: string; menu: ManualSection[] }
  | {
      kind: "manual";
      name: string;
      title: string;
      menu: ManualSection[];
      html?: string;
    }
  | { kind: "download"; cli: Command; mcp: Command }
  | { kind: "changelog"; releases: Release[] };

export const docsPage = (language: Language, name = "README") =>
  `${homeOf[language]}docs/${name === "README" ? "" : `${name}/`}`;

export const downloadPage = (language: Language) =>
  `${homeOf[language]}download/`;

export const changelogPage = (language: Language) =>
  `${homeOf[language]}changelog/`;

export const searchFile = (language: Language) =>
  `${docsPage(language)}search.json`;

export function pathOf(language: Language, page: Page): string {
  switch (page.kind) {
    case "home":
      return homeOf[language];
    case "download":
      return downloadPage(language);
    case "changelog":
      return changelogPage(language);
    case "overview":
      return docsPage(language);
    case "manual":
      return docsPage(language, page.name);
  }
}

export function neighboursOf(menu: ManualSection[], name: string) {
  const links = menu.flatMap((section) => section.links);
  const index = links.findIndex((link) => link.name === name);
  return { previous: links[index - 1], next: links[index + 1] };
}
