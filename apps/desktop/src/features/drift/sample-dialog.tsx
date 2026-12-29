import { translate } from "@mockvia/messages";
import { type MockFile, sampleRequestSchema } from "@mockvia/schema";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input, TextArea } from "../../components/ui/input.js";
import { Tick } from "../../components/ui/tick.js";
import { readJson, writeJson } from "../../model/json-text.js";

interface Sample {
  url?: string | undefined;
  body?: unknown;
}

interface SampleText {
  url: string;
  body: string;
}

const textOf = ({ url = "", body }: Sample = {}): SampleText => ({
  url,
  body: body === undefined ? "" : writeJson(body),
});

function useSampleProblems() {
  const { t } = useTranslation("drift");
  const language = useLanguage();
  const { url: urlSchema } = sampleRequestSchema.shape;
  return ({ url, body }: SampleText) => {
    const read = readJson(body);
    const isFine =
      read.ok && read.value !== null && typeof read.value === "object";
    const message =
      url.trim() === ""
        ? undefined
        : urlSchema.safeParse(url.trim()).error?.issues[0]?.message;
    return {
      url: message && translate(message, language),
      body: body.trim() === "" || isFine ? undefined : t("badJson"),
    };
  };
}

function sampleFrom({ url, body }: SampleText): Sample | undefined {
  const read = readJson(body);
  const sample = {
    ...(url.trim() !== "" && { url: url.trim() }),
    ...(body.trim() !== "" && read.ok && { body: read.value }),
  };
  return Object.keys(sample).length > 0 ? sample : undefined;
}

function SampleFields({
  title,
  placeholder,
  value,
  onChange,
}: {
  title: string;
  placeholder: string;
  value: SampleText;
  onChange(value: SampleText): void;
}) {
  const { t } = useTranslation("drift");
  const problems = useSampleProblems()(value);
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-2" aria-label={title}>
      <legend className="pb-1 font-semibold text-xs">{title}</legend>
      <Field
        label={t("sampleUrl")}
        htmlFor={`${id}-url`}
        problem={problems.url}
      >
        <Input
          id={`${id}-url`}
          className="font-mono"
          placeholder={placeholder}
          value={value.url}
          aria-invalid={problems.url !== undefined}
          onChange={({ target }) => onChange({ ...value, url: target.value })}
        />
      </Field>
      <Field
        label={t("sampleBody")}
        htmlFor={`${id}-body`}
        problem={problems.body}
      >
        <TextArea
          id={`${id}-body`}
          className="font-mono"
          rows={2}
          value={value.body}
          aria-invalid={problems.body !== undefined}
          onChange={({ target }) => onChange({ ...value, body: target.value })}
        />
      </Field>
    </fieldset>
  );
}

export function SampleDialog({
  mock,
  onClose,
}: {
  mock: MockFile;
  onClose(): void;
}) {
  const { t } = useTranslation(["drift", "common"]);
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const problemsOf = useSampleProblems();
  const { method, url, graphql, check, matchers = [] } = mock;
  const [main, setMain] = useState(() => textOf(check));
  const [send, setSend] = useState(check?.send ?? false);
  const [samples, setSamples] = useState<Record<string, SampleText>>(() =>
    Object.fromEntries(matchers.map((item) => [item.id, textOf(item.check)])),
  );
  const isWrong = [main, ...Object.values(samples)].some((sample) =>
    Object.values(problemsOf(sample)).some(Boolean),
  );
  const save = async () => {
    const { check: _check, ...rest } = mock;
    const nextCheck = { ...sampleFrom(main), ...(send && { send }) };
    const next = {
      ...rest,
      ...(matchers.length > 0 && {
        matchers: matchers.map(({ check: _old, ...matcher }) => {
          const sample = sampleFrom(samples[matcher.id] as SampleText);
          return { ...matcher, ...(sample && { check: sample }) };
        }),
      }),
      ...(Object.keys(nextCheck).length > 0 && { check: nextCheck }),
    } as MockFile;
    const isSaved = await attempt(() =>
      call("mock.save", { path, mock: next, base: mock }),
    );
    if (isSaved) onClose();
  };
  const placeholder =
    typeof url === "string" ? url.replace(/:[^/]+/g, "1") : "/orders/101";
  return (
    <Dialog
      title={t("sampleTitle", { mock: mock.id })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" disabled={isWrong} onClick={save}>
            {t("common:save")}
          </Button>
        </>
      }
    >
      <p className="text-soft text-xs">{t("sampleHelp")}</p>
      {graphql && <p className="text-soft text-xs">{t("sampleGraphqlHelp")}</p>}
      {method !== "GET" && method !== "ANY" && graphql?.type !== "query" && (
        <div>
          <Tick
            label={t("send", { method: graphql ? "mutation" : method })}
            checked={send}
            onChange={setSend}
          />
          <p className="pl-5 text-muted text-xs">{t("sendHelp")}</p>
        </div>
      )}
      <SampleFields
        title={t("mainRequest")}
        placeholder={placeholder}
        value={main}
        onChange={setMain}
      />
      {matchers.map(({ id }) => (
        <SampleFields
          key={id}
          title={t("forMatcher", { id })}
          placeholder={placeholder}
          value={samples[id] as SampleText}
          onChange={(value) => setSamples({ ...samples, [id]: value })}
        />
      ))}
    </Dialog>
  );
}
