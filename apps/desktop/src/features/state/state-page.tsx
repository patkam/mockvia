import type { StoreInfo } from "@mockvia/protocol";
import type { StateItem } from "@mockvia/schema";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input } from "../../components/ui/input.js";
import { JsonEditor } from "../../components/ui/json-editor.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { readJson, writeJson } from "../../model/json-text.js";
import { useChecks } from "../projects/checks.js";

function ItemsEditor({
  label,
  help,
  items,
  onSave,
}: {
  label: string;
  help: string;
  items: readonly StateItem[];
  onSave(items: never): Promise<unknown>;
}) {
  const { t } = useTranslation(["state", "common"]);
  const [draft, setDraft] = useState<string>();
  const [failure, setFailure] = useState<{ error: unknown }>();
  const text = draft ?? writeJson(items);
  const read = readJson(text);
  const isBig = read.ok && read.lossy;
  const save = async () => {
    if (!read.ok) return;
    setFailure(undefined);
    try {
      await onSave(read.value as never);
      setDraft(undefined);
    } catch (error) {
      setFailure({ error });
    }
  };
  const isChanged = draft !== undefined && draft !== writeJson(items);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted text-xs">{help}</p>
      <JsonEditor label={label} value={text} onChange={setDraft} minLines={8} />
      {isBig && <Notice tone="warning" title={t("bigNumber")} />}
      {failure && (
        <Notice tone="failed" title={t("cannotSave")}>
          <FailureText error={failure.error} />
        </Notice>
      )}
      {isChanged && (
        <div className="flex gap-1.5">
          <Button look="primary" disabled={!read.ok || isBig} onClick={save}>
            {t("common:save")}
          </Button>
          <Button
            onClick={() => {
              setDraft(undefined);
              setFailure(undefined);
            }}
          >
            {t("discard")}
          </Button>
        </div>
      )}
    </div>
  );
}

function StoreCard({ store }: { store: StoreInfo }) {
  const { t } = useTranslation(["state", "common"]);
  const { path, mocks } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const { name, seed, key } = store;
  const { data: items } = useProjectQuery("state.read", { path, name });
  const [view, setView] = useState<"live" | "seed">("live");
  const [deleting, setDeleting] = useState(false);
  const users = mocks.filter(({ state }) => state === name);
  return (
    <Card aria-label={name} className="flex min-w-0 flex-col gap-2.5 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-mono font-semibold text-[15px]">{name}</h2>
        {items && (
          <span className="text-muted text-xs">
            {t("items", { count: items.length })}
          </span>
        )}
        <span className="flex-1" />
        <Segmented
          label={t("view")}
          value={view}
          options={[
            { value: "live", label: t("live") },
            { value: "seed", label: t("seed") },
          ]}
          onChange={setView}
        />
        <Button
          size="small"
          aria-label={t("resetName", { name })}
          onClick={() => attempt(() => call("state.reset", { path, name }))}
        >
          <RotateCcw size={13} aria-hidden />
          {t("reset")}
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
      <p className="text-soft text-xs">
        {users.length > 0
          ? t("usedBy", { mocks: users.map(({ id }) => id).join(", ") })
          : t("unused")}
      </p>
      {view === "live" && items && (
        <ItemsEditor
          label={t("liveOf", { name })}
          help={t("liveHelp", { key })}
          items={items}
          onSave={(next) => call("state.write", { path, name, items: next })}
        />
      )}
      {view === "seed" && (
        <ItemsEditor
          label={t("seedOf", { name })}
          help={t("seedHelp", { name })}
          items={seed}
          onSave={(next) => call("store.saveSeed", { path, name, seed: next })}
        />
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
                  await attempt(() => call("store.delete", { path, name }));
                }}
              >
                {t("common:delete")}
              </Button>
            </>
          }
        >
          <p>{t("deleteHelp", { name })}</p>
        </Dialog>
      )}
    </Card>
  );
}

function CreateStoreDialog({ onClose }: { onClose(): void }) {
  const { t } = useTranslation(["state", "common"]);
  const { path, stores } = useProject();
  const call = useCall();
  const checks = useChecks();
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const problem = checks.id(
    name.trim(),
    stores.map((store) => store.name),
  );
  const create = async () => {
    setTried(true);
    if (problem !== undefined) return;
    try {
      await call("store.create", { path, name: name.trim() });
      onClose();
    } catch (error) {
      setFailure({ error });
    }
  };
  return (
    <Dialog
      title={t("create")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" onClick={create}>
            {t("common:create")}
          </Button>
        </>
      }
    >
      <Field
        label={t("common:name")}
        help={t("nameHelp")}
        problem={tried && problem}
      >
        <Input
          autoFocus
          aria-label={t("common:name")}
          className="font-mono"
          placeholder="cart"
          value={name}
          onChange={({ target }) => setName(target.value)}
          onKeyDown={({ key }) => {
            if (key === "Enter") void create();
          }}
        />
      </Field>
      {failure && <FailureText error={failure.error} />}
    </Dialog>
  );
}

export function StatePage() {
  const { t } = useTranslation(["state", "layout"]);
  const { path, stores } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const [creating, setCreating] = useState(false);
  const create = (
    <Button look="primary" onClick={() => setCreating(true)}>
      <Plus size={14} aria-hidden />
      {t("create")}
    </Button>
  );
  return (
    <>
      <PageHeader title={t("layout:state")}>
        {stores.length > 0 && (
          <>
            <Button
              onClick={() => attempt(() => call("state.reset", { path }))}
            >
              <RotateCcw size={14} aria-hidden />
              {t("resetAll")}
            </Button>
            {create}
          </>
        )}
      </PageHeader>
      {stores.length === 0 && (
        <EmptyCard title={t("empty")} actions={create}>
          {t("emptyHelp")}
        </EmptyCard>
      )}
      {stores.map((store) => (
        <StoreCard key={store.name} store={store} />
      ))}
      {creating && <CreateStoreDialog onClose={() => setCreating(false)} />}
    </>
  );
}
