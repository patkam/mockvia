import type { Language } from "../src/language.js";
import { readManual, readOverview, readReleases } from "../src/manual.js";
import type { Page } from "../src/page.js";

export function overviewPage(language: Language): Page {
  return { kind: "overview", ...readOverview(language) };
}

export function manualPage(language: Language, name: string): Page {
  const { menu } = readOverview(language);
  return { kind: "manual", name, menu, ...readManual(language, name) };
}

export function changelogPage(language: Language): Page {
  return { kind: "changelog", releases: readReleases(language) };
}
