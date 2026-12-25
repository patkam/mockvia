import { languages } from "@mockvia/messages";
import { useTranslation } from "react-i18next";
import { classNames } from "../components/ui/class-names.js";
import { useUnsavedCount } from "../features/mocks/drafts.js";
import { languageNames } from "../i18n/index.js";
import { useAppState } from "./app-state.js";
import { useEngine, useProjectQuery } from "./engine.js";
import { useLanguage, useSetLanguage } from "./language.js";
import { type Screen, useNavigation } from "./navigation.js";

const dots = {
  connecting: "bg-[#c58b00]",
  ready: "bg-[#3c8a5a]",
  failed: "bg-[#c93a4e]",
  stopped: "bg-[#9aa1ad]",
} as const;

function Dot({ look }: { look: keyof typeof dots }) {
  return <span className={classNames("size-2 rounded-full", dots[look])} />;
}

function ProjectStatus({ path }: { path: string }) {
  const { t } = useTranslation("layout");
  const { go } = useNavigation();
  const unsaved = useUnsavedCount(path);
  const { data } = useProjectQuery("project.read", { path });
  if (data?.state !== "ready") return null;
  const overrides = Object.keys(data.overrides).length;
  const link = (
    name: Screen["name"] & ("project" | "mocks" | "record"),
    text: string,
  ) => (
    <button
      type="button"
      onClick={() => go({ name })}
      className="text-accent hover:underline"
    >
      {text}
    </button>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => go({ name: "project" })}
        className="inline-flex items-center gap-1.5 hover:underline"
      >
        <Dot look={data.server ? "ready" : "stopped"} />
        {data.server ? t("serverOn", { url: data.server.url }) : t("serverOff")}
      </button>
      {data.recording && link("record", t("recording"))}
      {overrides > 0 && link("mocks", t("overrides", { count: overrides }))}
      {unsaved > 0 && link("mocks", t("unsaved", { count: unsaved }))}
    </>
  );
}

export function StatusBar() {
  const { t } = useTranslation("layout");
  const { status } = useEngine();
  const { current } = useAppState();
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  return (
    <footer className="flex h-6 shrink-0 items-center gap-4.5 border-edge border-t bg-sidebar px-3 text-[11px] text-soft">
      <span className="inline-flex items-center gap-1.5">
        <Dot look={status.phase} />
        {t(`engine.${status.phase}`)}
      </span>
      {current && <ProjectStatus path={current.path} />}
      <span className="flex-1" />
      {languages
        .filter((other) => other !== language)
        .map((other) => (
          <button
            key={other}
            type="button"
            lang={other}
            onClick={() => setLanguage(other)}
            className="text-accent hover:underline"
          >
            {languageNames[other]}
          </button>
        ))}
      {status.phase === "ready" && (
        <span>{t("engineVersion", { version: status.version })}</span>
      )}
      <span>{t("offline")}</span>
    </footer>
  );
}
