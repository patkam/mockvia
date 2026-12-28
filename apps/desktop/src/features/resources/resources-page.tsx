import type { ParamsOf, ResourceInfo } from "@mockvia/protocol";
import { FileInput, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import {
  CreateResourceDialog,
  type SeedSource,
  usePrefixCheck,
} from "./create-resource-dialog.js";
import { DataTable } from "./data-table.js";
import { RoutesTable } from "./routes-table.js";

const newIds = ["number", "uuid"] as const;

function Settings({
  resource,
  file,
  onPresets,
}: {
  resource: ResourceInfo;
  file: string;
  onPresets(names: string[]): void;
}) {
  const { t } = useTranslation("resources");
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const checkPrefix = usePrefixCheck();
  const id = useId();
  const { name, prefix = "", newId = "number", persist = false } = resource;
  const update = (changes: ParamsOf<"resource.update">["changes"]) =>
    attempt(async () => {
      const saved = await call("resource.update", { path, name, changes });
      onPresets(saved.changedPresets);
    });
  return (
    <div className="flex flex-col gap-2">
      <Field label={t("prefix")} htmlFor={`${id}-prefix`}>
        <span className="flex w-full max-w-[260px]">
          <SavedInput
            id={`${id}-prefix`}
            className="font-mono"
            placeholder="/api"
            value={prefix}
            check={checkPrefix}
            onSave={(next) => update({ prefix: next || null })}
          />
        </span>
      </Field>
      <Field label={t("newId")}>
        <Select
          label={t("newId")}
          className="w-[260px]"
          value={newId}
          options={newIds.map((value) => ({
            value,
            label: t(`newIds.${value}`),
          }))}
          onChange={(next) => update({ newId: next })}
        />
      </Field>
      <Tick
        label={t("persist")}
        checked={persist}
        onChange={(next) => update({ persist: next })}
      />
      {persist ? (
        <Notice tone="warning" title={t("persistWarning")}>
          {t("persistWarningHelp", { file })}
        </Notice>
      ) : (
        <p className="text-muted text-xs">{t("persistHelp")}</p>
      )}
    </div>
  );
}

function CollectionView({
  resource,
  collection,
}: {
  resource: ResourceInfo;
  collection: ResourceInfo["collections"][number];
}) {
  const { path } = useProject();
  const { data: items } = useProjectQuery("state.read", {
    path,
    name: collection.store,
  });
  return (
    <>
      <RoutesTable
        resource={resource}
        collection={collection.name}
        items={items ?? []}
      />
      {items && <DataTable collection={collection} items={items} />}
    </>
  );
}

function ResourceCard({
  resource,
  onPresets,
}: {
  resource: ResourceInfo;
  onPresets(names: string[]): void;
}) {
  const { t } = useTranslation(["resources", "common"]);
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const [chosen, setChosen] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const { data: counts = {} } = useProjectQuery("state.counts", { path });
  const { name, collections, persist = false } = resource;
  const file = `resources/${name}.json`;
  const shown =
    collections.find((collection) => collection.name === chosen) ??
    collections[0];
  return (
    <Card aria-label={name} className="flex min-w-0 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-mono font-semibold text-[15px]">{name}</h2>
        <span className="font-mono text-muted text-xs">{file}</span>
        <span className="flex-1" />
        <Button
          size="small"
          disabled={persist}
          aria-label={t("resetName", { name })}
          onClick={() => attempt(() => call("state.reset", { path, name }))}
        >
          <RotateCcw size={13} aria-hidden />
          {t("reset")}
        </Button>
        <Button
          size="small"
          disabled={persist}
          title={t("saveSeedHelp", { file })}
          onClick={() =>
            attempt(() => call("resource.saveSeed", { path, name }))
          }
        >
          <Save size={13} aria-hidden />
          {t("saveSeed")}
        </Button>
        <Button
          size="small"
          look="danger"
          aria-label={t("deleteName", { name })}
          onClick={() => setDeleting(true)}
        >
          <Trash2 size={13} aria-hidden />
        </Button>
      </div>
      <Settings resource={resource} file={file} onPresets={onPresets} />
      {shown && (
        <>
          <div className="min-w-0 overflow-x-auto">
            <Segmented
              label={t("collections", { name })}
              value={shown.name}
              options={collections.map((collection) => ({
                value: collection.name,
                label: `${collection.name} (${
                  collection.isSingle
                    ? t("single")
                    : (counts[collection.store] ?? 0)
                })`,
              }))}
              onChange={setChosen}
            />
          </div>
          <CollectionView
            key={shown.name}
            resource={resource}
            collection={shown}
          />
        </>
      )}
      {deleting && (
        <Dialog
          title={t("deleteName", { name })}
          onClose={() => setDeleting(false)}
          footer={
            <>
              <Button onClick={() => setDeleting(false)}>
                {t("common:cancel")}
              </Button>
              <Button
                look="danger"
                onClick={async () => {
                  setDeleting(false);
                  await attempt(async () => {
                    const saved = await call("resource.delete", { path, name });
                    onPresets(saved.changedPresets);
                  });
                }}
              >
                {t("common:delete")}
              </Button>
            </>
          }
        >
          <p>{t("deleteHelp", { file })}</p>
        </Dialog>
      )}
    </Card>
  );
}

export function ResourcesPage() {
  const { t } = useTranslation(["resources", "layout"]);
  const { resources } = useProject();
  const [creating, setCreating] = useState<SeedSource>();
  const [presets, setPresets] = useState<string[]>([]);
  return (
    <>
      <PageHeader title={t("layout:resources")}>
        {resources.length > 0 && (
          <Button look="primary" onClick={() => setCreating("file")}>
            <Plus size={14} aria-hidden />
            {t("create")}
          </Button>
        )}
      </PageHeader>
      {presets.length > 0 && (
        <Notice
          tone="warning"
          title={t("changedPresets", { names: presets.join(", ") })}
        />
      )}
      {resources.length === 0 && (
        <EmptyCard
          title={t("empty")}
          actions={
            <>
              <Button look="primary" onClick={() => setCreating("file")}>
                <FileInput size={14} aria-hidden />
                {t("pick")}
              </Button>
              <Button onClick={() => setCreating("sample")}>
                {t("sample")}
              </Button>
            </>
          }
        >
          {t("emptyHelp")}
        </EmptyCard>
      )}
      {resources.map((resource) => (
        <ResourceCard
          key={resource.name}
          resource={resource}
          onPresets={setPresets}
        />
      ))}
      {creating && (
        <CreateResourceDialog
          from={creating}
          onClose={() => setCreating(undefined)}
        />
      )}
    </>
  );
}
