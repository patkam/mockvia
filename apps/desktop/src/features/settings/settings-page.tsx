import { languages, translate } from "@mockvia/messages";
import type { ParamsOf } from "@mockvia/protocol";
import {
  corsSchema,
  defaultFakeLocale,
  fakeLocales,
  fakeSettingsSchema,
  openApiSourceSchema,
} from "@mockvia/schema";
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
import { ServersCard } from "../servers/servers-card.js";
import { McpCard } from "./mcp-card.js";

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

const sourceHints = {
  openapi: "openapi.yaml",
  graphql: "schema.graphql",
} as const;

function SourceField({ name }: { name: keyof typeof sourceHints }) {
  const { t } = useTranslation("settings");
  const { path, project } = useProject();
  const { pickFile } = usePlatform();
  const language = useLanguage();
  const call = useCall();
  const attempt = useAttempt();
  const save = (text: string) =>
    attempt(() =>
      call("project.update", { path, changes: { [name]: text || null } }),
    );
  const pick = async () => {
    const file = await pickFile(t(`pickSource.${name}`));
    if (file !== undefined) await save(file);
  };
  return (
    <Field label={t(name)} help={t(`${name}Help`)}>
      <div className="flex w-full max-w-[560px] items-start gap-1.5">
        <SavedInput
          aria-label={t(name)}
          className="font-mono"
          placeholder={sourceHints[name]}
          value={project[name] ?? ""}
          check={(text) => {
            if (text === "") return undefined;
            const read = openApiSourceSchema.safeParse(text);
            const message = read.error?.issues[0]?.message;
            return message && translate(message, language);
          }}
          onSave={save}
        />
        <Button aria-label={t(`pickSource.${name}`)} onClick={pick}>
          {t("pick")}
        </Button>
      </div>
    </Field>
  );
}

const originsIn = (text: string) => text.split(/[\s,]+/).filter(Boolean);

function OriginsField({
  origins,
  onSave,
}: {
  origins: readonly string[];
  onSave(cors: true | string[]): Promise<boolean>;
}) {
  const { t } = useTranslation("settings");
  const language = useLanguage();
  return (
    <div className="flex max-w-[560px] flex-col gap-1 pt-1.5 pl-5">
      <SavedInput
        aria-label={t("origins")}
        className="font-mono"
        placeholder={t("everyOrigin")}
        value={origins.join(", ")}
        check={(text) => {
          const [first] = originsIn(text).flatMap(
            (origin) => corsSchema.safeParse([origin]).error?.issues ?? [],
          );
          return first && translate(first.message, language);
        }}
        onSave={(text) => {
          const list = originsIn(text);
          return onSave(list.length > 0 ? list : true);
        }}
      />
      <p className="text-muted text-xs">{t("originsHelp")}</p>
    </div>
  );
}

function FakeFields({
  onSave,
}: {
  onSave(changes: ParamsOf<"project.update">["changes"]): Promise<boolean>;
}) {
  const { t } = useTranslation("settings");
  const { project } = useProject();
  const { fake = {} } = project;
  return (
    <>
      <Field label={t("fakeLocale")} help={t("fakeLocaleHelp")}>
        <Segmented
          label={t("fakeLocale")}
          value={fake.locale ?? defaultFakeLocale}
          options={fakeLocales.map((value) => ({
            value,
            label: languageNames[value],
            lang: value,
          }))}
          onChange={(locale) => onSave({ fake: { ...fake, locale } })}
        />
      </Field>
      <Field label={t("fakeSeed")} help={t("fakeSeedHelp")}>
        <div className="flex w-[220px]">
          <SavedInput
            aria-label={t("fakeSeed")}
            className="font-mono"
            inputMode="numeric"
            placeholder={t("fakeRandom")}
            value={fake.seed?.toString() ?? ""}
            check={(text) =>
              text === "" ||
              fakeSettingsSchema.safeParse({ seed: Number(text) }).success
                ? undefined
                : t("fakeSeedProblem")
            }
            onSave={(text) => {
              const { seed: _seed, ...rest } = fake;
              const next = text === "" ? rest : { ...rest, seed: Number(text) };
              return onSave({
                fake: Object.keys(next).length > 0 ? next : null,
              });
            }}
          />
        </div>
      </Field>
    </>
  );
}

function ProjectCard() {
  const { t } = useTranslation("settings");
  const { path, project } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const { cors = true } = project;
  const change = (changes: ParamsOf<"project.update">["changes"]) =>
    attempt(() => call("project.update", { path, changes }));
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <div className="flex items-baseline gap-2">
        <h2 className="font-semibold text-[15px]">{t("project")}</h2>
        <span className="text-muted text-xs">{t("savedAtOnce")}</span>
      </div>
      <SourceField name="openapi" />
      <SourceField name="graphql" />
      <FakeFields onSave={change} />
      {(["cors", "matchHeader"] as const).map((name) => (
        <div key={name}>
          <Tick
            label={t(name)}
            checked={project[name] !== false}
            onChange={(checked) => change({ [name]: checked })}
          />
          <p className="pl-5 text-muted text-xs">{t(`${name}Help`)}</p>
          {name === "cors" && cors !== false && (
            <OriginsField
              origins={cors === true ? [] : cors}
              onSave={(origins) => change({ cors: origins })}
            />
          )}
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
      <ServersCard />
      {inProject && <ProjectCard />}
      {inProject && <McpCard />}
    </>
  );
}
