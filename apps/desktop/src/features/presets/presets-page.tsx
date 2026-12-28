import { Pencil, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { useProject, useReadOnly } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input } from "../../components/ui/input.js";
import { MethodName } from "../../components/ui/method.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Select } from "../../components/ui/select.js";
import { useResponseNames } from "../mocks/response-name.js";
import { useChecks } from "../projects/checks.js";

interface Editing {
  previousName: string | null;
  name: string;
  overrides: Record<string, string>;
}

const followMatchers = "";

function PresetDialog({
  preset,
  onClose,
}: {
  preset: Editing;
  onClose(): void;
}) {
  const { t } = useTranslation(["presets", "common", "errors"]);
  const { path, project, mocks } = useProject();
  const call = useCall();
  const checks = useChecks();
  const responsesOf = useResponseNames();
  const [name, setName] = useState(preset.name);
  const [overrides, setOverrides] = useState(preset.overrides);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const taken = Object.keys(project.presets ?? {}).filter(
    (other) => other !== preset.previousName,
  );
  const problem = checks.newName(name, taken);
  const save = async () => {
    setTried(true);
    if (problem !== undefined) return;
    try {
      await call("preset.save", {
        path,
        name: name.trim(),
        previousName: preset.previousName,
        overrides,
      });
      onClose();
    } catch (error) {
      setFailure({ error });
    }
  };
  const choose = (mock: string, response: string) => {
    const { [mock]: _before, ...rest } = overrides;
    setOverrides(
      response === followMatchers ? rest : { ...rest, [mock]: response },
    );
  };
  return (
    <Dialog
      title={t(preset.previousName === null ? "create" : "edit")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" onClick={save}>
            {t("common:save")}
          </Button>
        </>
      }
    >
      <Field label={t("name")} problem={tried && problem}>
        <Input
          autoFocus
          aria-label={t("name")}
          placeholder={t("nameHint")}
          value={name}
          onChange={({ target }) => setName(target.value)}
        />
      </Field>
      <p className="text-muted text-xs">{t("chooseHelp")}</p>
      {mocks.map((mock) => (
        <div
          key={mock.id}
          className="grid grid-cols-[minmax(0,1fr)_210px] items-center gap-2"
        >
          <span className="flex min-w-0 items-baseline gap-1.5">
            <MethodName method={mock.method} />
            <span className="truncate font-mono text-xs">{mock.id}</span>
          </span>
          <Select
            label={t("responseOf", { mock: mock.id })}
            value={overrides[mock.id] ?? followMatchers}
            options={[
              { value: followMatchers, label: t("follow") },
              ...responsesOf(mock).map((response) => ({
                value: response.id,
                label: `${response.status} ${response.name}`,
              })),
            ]}
            onChange={(response) => choose(mock.id, response)}
          />
        </div>
      ))}
      {failure && (
        <Notice tone="failed" title={t("errors:title")}>
          <FailureText error={failure.error} />
        </Notice>
      )}
    </Dialog>
  );
}

export function PresetsPage() {
  const { t } = useTranslation([
    "presets",
    "common",
    "layout",
    "mocks",
    "servers",
  ]);
  const {
    path,
    project,
    mocks,
    overrides,
    preset: active,
    remote,
  } = useProject();
  const isReadOnly = useReadOnly();
  const call = useCall();
  const attempt = useAttempt();
  const responsesOf = useResponseNames();
  const [editing, setEditing] = useState<Editing>();
  const [deleting, setDeleting] = useState<string>();
  const presets = Object.entries(project.presets ?? {});
  const hasOverrides = Object.keys(overrides).length > 0;
  const add = (from: Record<string, string> = {}) =>
    setEditing({ previousName: null, name: "", overrides: from });
  const nameOf = (mock: string, response: string) => {
    const file = mocks.find(({ id }) => id === mock);
    const found = file && responsesOf(file).find(({ id }) => id === response);
    return found ? `${found.status} ${found.name}` : response;
  };
  const actions = (
    <>
      {hasOverrides && (
        <>
          <Button
            disabled={isReadOnly}
            onClick={() => attempt(() => call("override.reset", { path }))}
          >
            <RotateCcw size={14} aria-hidden />
            {t("mocks:resetAll")}
          </Button>
          {!remote && (
            <Button onClick={() => add(overrides)}>{t("fromCurrent")}</Button>
          )}
        </>
      )}
      {!remote && (
        <Button look="primary" onClick={() => add()}>
          <Plus size={14} aria-hidden />
          {t("create")}
        </Button>
      )}
    </>
  );
  return (
    <>
      <PageHeader title={t("layout:presets")}>
        {presets.length > 0 && actions}
      </PageHeader>
      {presets.length === 0 && (
        <EmptyCard title={t("empty")} actions={actions}>
          {t(remote ? "servers:noPresets" : "emptyHelp")}
        </EmptyCard>
      )}
      <ul className="flex flex-col gap-2">
        {presets.map(([name, wanted]) => {
          const isActive = active?.name === name;
          return (
            <li key={name}>
              <Card
                aria-label={name}
                className={
                  isActive
                    ? "flex flex-col gap-2 border-accent p-3"
                    : "flex flex-col gap-2 p-3"
                }
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="font-semibold">{name}</h2>
                  {isActive && (
                    <Chip tone={active.modified ? "warning" : "accent"}>
                      {t(active.modified ? "modified" : "active")}
                    </Chip>
                  )}
                  <span className="flex-1" />
                  {!remote && (
                    <>
                      <Button
                        size="small"
                        aria-label={t("editName", { name })}
                        onClick={() =>
                          setEditing({
                            previousName: name,
                            name,
                            overrides: wanted,
                          })
                        }
                      >
                        <Pencil size={13} aria-hidden />
                        {t("editShort")}
                      </Button>
                      <Button
                        size="small"
                        look="danger"
                        aria-label={t("deleteName", { name })}
                        onClick={() => setDeleting(name)}
                      >
                        <Trash2 size={13} aria-hidden />
                      </Button>
                    </>
                  )}
                  <Button
                    size="small"
                    look="primary"
                    aria-label={t("applyName", { name })}
                    disabled={isReadOnly || (isActive && !active.modified)}
                    onClick={() =>
                      attempt(() => call("preset.apply", { path, name }))
                    }
                  >
                    <Play size={13} aria-hidden />
                    {t("apply")}
                  </Button>
                </div>
                {Object.keys(wanted).length === 0 ? (
                  <p className="text-soft">{t("allFollow")}</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {Object.entries(wanted).map(([mock, response]) => (
                      <li key={mock}>
                        <Chip>
                          <span className="font-mono">{mock}</span>
                          {`: ${nameOf(mock, response)}`}
                        </Chip>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      {editing && (
        <PresetDialog preset={editing} onClose={() => setEditing(undefined)} />
      )}
      {deleting !== undefined && (
        <Dialog
          title={t("deleteName", { name: deleting })}
          onClose={() => setDeleting(undefined)}
          footer={
            <>
              <Button onClick={() => setDeleting(undefined)}>
                {t("common:cancel")}
              </Button>
              <Button
                look="danger"
                onClick={async () => {
                  setDeleting(undefined);
                  await attempt(() =>
                    call("preset.delete", { path, name: deleting }),
                  );
                }}
              >
                {t("common:delete")}
              </Button>
            </>
          }
        >
          <p>{t("deleteHelp")}</p>
        </Dialog>
      )}
    </>
  );
}
