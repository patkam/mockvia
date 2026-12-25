import { languages, translate } from "@mockvia/messages";
import { openApiSourceSchema } from "@mockvia/schema";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage, useSetLanguage } from "../../app/language.js";
import { usePlatform } from "../../app/platform.js";
import { useProject } from "../../app/project.js";
import { themes } from "../../app/saved-state.js";
import { useSetTheme } from "../../app/theme.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Field } from "../../components/ui/field.js";
import { SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Tick } from "../../components/ui/tick.js";
import { languageNames } from "../../i18n/index.js";

function AppCard() {
  const { t } = useTranslation("settings");
  const { saved } = useAppState();
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  const setTheme = useSetTheme();
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold text-[15px]">{t("app")}</h2>
      <Field label={t("language")}>
        <Segmented
          label={t("language")}
          value={language}
          options={languages.map((value) => ({
            value,
            label: languageNames[value],
            lang: value,
          }))}
          onChange={setLanguage}
        />
      </Field>
      <Field label={t("theme")}>
        <Segmented
          label={t("theme")}
          value={saved.theme ?? "system"}
          options={themes.map((value) => ({
            value,
            label: t(`themes.${value}`),
          }))}
          onChange={setTheme}
        />
      </Field>
    </Card>
  );
}

function OpenApiField() {
  const { t } = useTranslation("settings");
  const { path, project } = useProject();
  const { pickFile } = usePlatform();
  const language = useLanguage();
  const call = useCall();
  const attempt = useAttempt();
  const save = (text: string) =>
    attempt(() =>
      call("project.update", { path, changes: { openapi: text || null } }),
    );
  const pick = async () => {
    const file = await pickFile(t("pickOpenapi"));
    if (file !== undefined) await save(file);
  };
  return (
    <Field label={t("openapi")} help={t("openapiHelp")}>
      <div className="flex w-full max-w-[560px] items-start gap-1.5">
        <SavedInput
          aria-label={t("openapi")}
          className="font-mono"
          placeholder="openapi.yaml"
          value={project.openapi ?? ""}
          check={(text) => {
            if (text === "") return undefined;
            const read = openApiSourceSchema.safeParse(text);
            const message = read.error?.issues[0]?.message;
            return message && translate(message, language);
          }}
          onSave={save}
        />
        <Button onClick={pick}>{t("pick")}</Button>
      </div>
    </Field>
  );
}

function ProjectCard() {
  const { t } = useTranslation("settings");
  const { path, project } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <div className="flex items-baseline gap-2">
        <h2 className="font-semibold text-[15px]">{t("project")}</h2>
        <span className="text-muted text-xs">{t("savedAtOnce")}</span>
      </div>
      <OpenApiField />
      {(["cors", "matchHeader"] as const).map((name) => (
        <div key={name}>
          <Tick
            label={t(name)}
            checked={project[name] ?? true}
            onChange={(checked) =>
              attempt(() =>
                call("project.update", { path, changes: { [name]: checked } }),
              )
            }
          />
          <p className="pl-5 text-muted text-xs">{t(`${name}Help`)}</p>
        </div>
      ))}
    </Card>
  );
}

export function SettingsPage({ inProject = false }: { inProject?: boolean }) {
  const { t } = useTranslation("layout");
  return (
    <>
      <PageHeader title={t("settings")} />
      <AppCard />
      {inProject && <ProjectCard />}
    </>
  );
}
