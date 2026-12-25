import { defaultPort } from "@mockvia/schema";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input } from "../../components/ui/input.js";
import { useChecks } from "./checks.js";

interface Prefilled {
  name: string;
  location: string;
}

type CreateProject = (prefilled?: Prefilled) => void;

const CreateProjectContext = createContext<CreateProject | undefined>(
  undefined,
);

export function CreateProjectProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Prefilled>();
  const create: CreateProject = (prefilled = { name: "", location: "" }) =>
    setDraft(prefilled);
  return (
    <CreateProjectContext value={create}>
      {children}
      {draft && (
        <CreateProjectDialog
          prefilled={draft}
          onClose={() => setDraft(undefined)}
        />
      )}
    </CreateProjectContext>
  );
}

export function useCreateProject(): CreateProject {
  const create = useContext(CreateProjectContext);
  if (!create) throw new Error("no create project provider");
  return create;
}

function CreateProjectDialog({
  prefilled,
  onClose,
}: {
  prefilled: Prefilled;
  onClose(): void;
}) {
  const { t } = useTranslation(["projects", "common", "errors"]);
  const platform = usePlatform();
  const call = useCall();
  const queries = useQueryClient();
  const checks = useChecks();
  const { openProject } = useAppState();
  const { go } = useNavigation();
  const id = useId();
  const [name, setName] = useState(prefilled.name);
  const [location, setLocation] = useState(prefilled.location);
  const [port, setPort] = useState(String(defaultPort));
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const [working, setWorking] = useState(false);

  const separator = location.includes("\\") ? "\\" : "/";
  const target = `${location.replace(/[\\/]+$/, "")}${separator}${name.trim()}`;
  const problems = {
    name: checks.projectName(name),
    location: location === "" ? t("noFolder") : undefined,
    port: checks.port(port),
  };
  const shown = tried ? problems : undefined;

  const create = async () => {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    setWorking(true);
    setFailure(undefined);
    try {
      const { path } = await call("project.create", {
        name: name.trim(),
        location,
        port: Number(port),
      });
      await queries.invalidateQueries({ queryKey: [path] });
      openProject({ path, name: name.trim() });
      go({ name: "project" });
      onClose();
    } catch (error) {
      setFailure({ error });
      setWorking(false);
    }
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
            disabled={working}
            type="submit"
            form={`${id}-form`}
          >
            {t("createButton")}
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
          label={t("name")}
          htmlFor={`${id}-name`}
          help={t("nameHelp")}
          problem={shown?.name}
        >
          <Input
            id={`${id}-name`}
            autoFocus
            value={name}
            placeholder={t("namePlaceholder")}
            aria-invalid={shown?.name !== undefined}
            onChange={({ target: input }) => setName(input.value)}
          />
        </Field>
        <Field
          label={t("location")}
          help={location !== "" && t("locationHelp", { path: target })}
          problem={shown?.location}
        >
          <div className="flex w-full min-w-0 items-center gap-1.5">
            <span
              title={location}
              className={classNames(
                "min-w-0 flex-1 truncate text-soft",
                location !== "" && "font-mono",
              )}
            >
              {location || t("noFolder")}
            </span>
            <Button
              size="small"
              onClick={async () => {
                const chosen = await platform.pickFolder(t("folderDialog"));
                if (chosen !== undefined) setLocation(chosen);
              }}
            >
              {t("chooseFolder")}
            </Button>
          </div>
        </Field>
        <Field
          label={t("port")}
          htmlFor={`${id}-port`}
          help={t("portHelp")}
          problem={shown?.port}
        >
          <Input
            id={`${id}-port`}
            inputMode="numeric"
            className="max-w-[110px] font-mono"
            value={port}
            aria-invalid={shown?.port !== undefined}
            onChange={({ target: input }) => setPort(input.value)}
          />
        </Field>
      </form>
      {failure && (
        <Notice tone="failed" title={t("errors:title")}>
          <FailureText error={failure.error} />
        </Notice>
      )}
    </Dialog>
  );
}
