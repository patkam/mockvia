import { projectFileSchema, slug } from "@mockvia/schema";
import { FolderOpen } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { useProject } from "../../app/project.js";
import { baseName } from "../../app/saved-state.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input } from "../../components/ui/input.js";
import { Segmented } from "../../components/ui/segmented.js";
import { useChecks } from "../projects/checks.js";

export type SeedSource = "sample" | "file";

export function usePrefixCheck() {
  const { t } = useTranslation("resources");
  return (prefix: string): string | undefined =>
    prefix === "" ||
    projectFileSchema.shape.resources.safeParse({ db: { prefix } }).success
      ? undefined
      : t("badPrefix");
}

const nameOfFile = (file: string) =>
  slug(baseName(file).replace(/\.[^.]*$/, "")) || "db";

export function CreateResourceDialog({
  from,
  onClose,
}: {
  from: SeedSource;
  onClose(): void;
}) {
  const { t } = useTranslation(["resources", "common"]);
  const { path, resources } = useProject();
  const { pickFile } = usePlatform();
  const call = useCall();
  const checks = useChecks();
  const checkPrefix = usePrefixCheck();
  const id = useId();
  const [source, setSource] = useState(from);
  const [file, setFile] = useState("");
  const [typedName, setTypedName] = useState<string>();
  const [prefix, setPrefix] = useState("");
  const [tried, setTried] = useState(false);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const name =
    typedName ?? (source === "file" && file !== "" ? nameOfFile(file) : "db");
  const problems = {
    file: source === "file" ? checks.required(file) : undefined,
    name: checks.id(
      name.trim(),
      resources.map((resource) => resource.name),
    ),
    prefix: checkPrefix(prefix.trim()),
  };
  const shown = tried ? problems : undefined;
  const create = async () => {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    setFailure(undefined);
    setWorking(true);
    try {
      await call("resource.create", {
        path,
        name: name.trim(),
        prefix: prefix.trim() || null,
        from: source === "file" ? file.trim() : null,
      });
      onClose();
    } catch (error) {
      setFailure({ error });
      setWorking(false);
    }
  };
  const pick = async () => {
    const picked = await pickFile(t("pickTitle"));
    if (picked !== undefined) setFile(picked);
  };
  return (
    <Dialog
      title={t("create")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            type="submit"
            form={`${id}-form`}
            disabled={working}
          >
            {t("common:create")}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <Field
          label={t("source")}
          help={source === "sample" && t("sampleHelp")}
        >
          <Segmented<SeedSource>
            label={t("source")}
            value={source}
            options={[
              { value: "sample", label: t("sample") },
              { value: "file", label: t("file") },
            ]}
            onChange={setSource}
          />
        </Field>
        {source === "file" && (
          <Field
            label={t("filePath")}
            htmlFor={`${id}-file`}
            help={t("fileHelp")}
            problem={shown?.file}
          >
            <span className="flex w-full gap-1.5">
              <Input
                id={`${id}-file`}
                className="font-mono"
                placeholder="db.json"
                value={file}
                onChange={({ target }) => setFile(target.value)}
              />
              <Button onClick={pick}>
                <FolderOpen size={14} aria-hidden />
                {t("pick")}
              </Button>
            </span>
          </Field>
        )}
        <Field
          label={t("common:name")}
          htmlFor={`${id}-name`}
          help={t("nameHelp", { name: name.trim() })}
          problem={shown?.name}
        >
          <Input
            id={`${id}-name`}
            className="font-mono"
            value={name}
            onChange={({ target }) => setTypedName(target.value)}
          />
        </Field>
        <Field
          label={t("prefix")}
          htmlFor={`${id}-prefix`}
          help={t("prefixHelp")}
          problem={shown?.prefix}
        >
          <Input
            id={`${id}-prefix`}
            className="font-mono"
            placeholder="/api"
            value={prefix}
            onChange={({ target }) => setPrefix(target.value)}
          />
        </Field>
        {failure && (
          <Notice tone="failed" title={t("cannotCreate")}>
            <FailureText error={failure.error} />
          </Notice>
        )}
      </form>
    </Dialog>
  );
}
