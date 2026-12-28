import { type Language, languages } from "@mockvia/messages";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import enCommon from "./en/common.json";
import enDrift from "./en/drift.json";
import enEditor from "./en/editor.json";
import enErrors from "./en/errors.json";
import enFlow from "./en/flow.json";
import enImport from "./en/import.json";
import enLayout from "./en/layout.json";
import enLog from "./en/log.json";
import enMocks from "./en/mocks.json";
import enPresets from "./en/presets.json";
import enProjects from "./en/projects.json";
import enRecord from "./en/record.json";
import enResources from "./en/resources.json";
import enServers from "./en/servers.json";
import enSessions from "./en/sessions.json";
import enSettings from "./en/settings.json";
import enState from "./en/state.json";
import enTest from "./en/test.json";
import thCommon from "./th/common.json";
import thDrift from "./th/drift.json";
import thEditor from "./th/editor.json";
import thErrors from "./th/errors.json";
import thFlow from "./th/flow.json";
import thImport from "./th/import.json";
import thLayout from "./th/layout.json";
import thLog from "./th/log.json";
import thMocks from "./th/mocks.json";
import thPresets from "./th/presets.json";
import thProjects from "./th/projects.json";
import thRecord from "./th/record.json";
import thResources from "./th/resources.json";
import thServers from "./th/servers.json";
import thSessions from "./th/sessions.json";
import thSettings from "./th/settings.json";
import thState from "./th/state.json";
import thTest from "./th/test.json";

const th = {
  common: thCommon,
  drift: thDrift,
  editor: thEditor,
  errors: thErrors,
  flow: thFlow,
  import: thImport,
  layout: thLayout,
  log: thLog,
  mocks: thMocks,
  presets: thPresets,
  projects: thProjects,
  record: thRecord,
  resources: thResources,
  servers: thServers,
  sessions: thSessions,
  settings: thSettings,
  state: thState,
  test: thTest,
};

const en = {
  common: enCommon,
  drift: enDrift,
  editor: enEditor,
  errors: enErrors,
  flow: enFlow,
  import: enImport,
  layout: enLayout,
  log: enLog,
  mocks: enMocks,
  presets: enPresets,
  projects: enProjects,
  record: enRecord,
  resources: enResources,
  servers: enServers,
  sessions: enSessions,
  settings: enSettings,
  state: enState,
  test: enTest,
};

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: typeof th;
  }
}

export const languageNames: Readonly<Record<Language, string>> = {
  th: "ไทย",
  en: "English",
};

export function languageOf(tags: readonly string[]): Language {
  const known = tags
    .map((tag) => tag.toLowerCase().split("-")[0])
    .find((tag) => languages.some((language) => language === tag));
  return (known as Language | undefined) ?? "en";
}

export async function startI18n(language: Language): Promise<void> {
  i18next.on("languageChanged", (current) => {
    document.documentElement.lang = current;
  });
  await i18next.use(initReactI18next).init({
    lng: language,
    fallbackLng: false,
    supportedLngs: languages,
    ns: Object.keys(th),
    defaultNS: "common",
    resources: { th, en },
    interpolation: { escapeValue: false },
  });
}

export { i18next };
