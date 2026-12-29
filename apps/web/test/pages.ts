import type { Language } from "../src/language.js";
import {
  readCommand,
  readManual,
  readOverview,
  readReleases,
} from "../src/manual.js";
import type { Page } from "../src/page.js";

export function overviewPage(language: Language): Page {
  return { kind: "overview", ...readOverview(language) };
}

export function manualPage(language: Language, name: string): Page {
  const { menu } = readOverview(language);
  return { kind: "manual", name, menu, ...readManual(language, name) };
}

export function downloadPage(language: Language): Page {
  return {
    kind: "download",
    cli: readCommand(language, "install"),
    mcp: readCommand(language, "claude"),
  };
}

export function changelogPage(language: Language): Page {
  return { kind: "changelog", releases: readReleases(language) };
}
