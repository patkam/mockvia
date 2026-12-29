import type { MockFile } from "@mockvia/schema";
import { ClipboardPaste, FileInput, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { useProject, useReadOnly } from "../../app/project.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip, ChipButton } from "../../components/ui/chip.js";
import { Input } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import {
  kindOf,
  type MockKind,
  mockOf,
  newGraphqlMock,
  newMock,
  newWebsocketMock,
  testRequestOf,
} from "../../model/changes.js";
import { isUnsaved, type MockDraft, mockFile } from "../../model/draft.js";
import { useDrifts } from "../drift/drifts.js";
import { CurlDialog } from "./curl-dialog.js";
import { useDrafts } from "./drafts.js";
import { EndpointMethod, nameText, urlText } from "./endpoint.js";
import { useResponseNames } from "./response-name.js";

const kinds = ["rest", "graphql", "websocket"] as const;

type Kind = "all" | MockKind;

export function OverrideChips({ mock }: { mock: MockFile }) {
  const { t } = useTranslation("mocks");
  const { path, overrides } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const responses = useResponseNames()(mock);
  const isReadOnly = useReadOnly();
  const chosen = overrides[mock.id];
  const force = (response: string | null) =>
    attempt(() => call("override.set", { path, mock: mock.id, response }));
  return (
    <fieldset
      aria-label={t("overrideOf", { mock: mock.id })}
      className="flex flex-wrap gap-1"
    >
      <ChipButton
        disabled={isReadOnly}
        pressed={chosen === undefined}
        onClick={() => force(null)}
      >
        {t("auto")}
      </ChipButton>
      {responses.map(({ id, name, status }) => (
        <ChipButton
          key={id}
          disabled={isReadOnly}
          pressed={chosen === id}
          title={t("force", { name })}
          onClick={() => force(chosen === id ? null : id)}
        >
          <span className="font-mono">{status}</span> {name}
        </ChipButton>
      ))}
    </fieldset>
  );
}

export function OverridesNotice() {
  const { t } = useTranslation("mocks");
  const { path, overrides, preset } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const isReadOnly = useReadOnly();
  const count = Object.keys(overrides).length;
  if (count === 0) return null;
  return (
    <Notice
      tone="warning"
      title={
        preset
          ? t(preset.modified ? "overriddenByChanged" : "overriddenBy", {
              count,
              preset: preset.name,
            })
          : t("overridden", { count })
      }
    >
      <Button
        size="small"
        className="self-start"
        disabled={isReadOnly}
        onClick={() => attempt(() => call("override.reset", { path }))}
      >
        <RotateCcw size={13} aria-hidden />
        {t("resetAll")}
      </Button>
    </Notice>
  );
}

function NewMockRow({ id, draft }: { id: string; draft: MockDraft }) {
  const { t } = useTranslation("mocks");
  const { go } = useNavigation();
  return (
    <tr>
      <Cell>
        <EndpointMethod {...draft} />
      </Cell>
      <Cell>
        <LinkButton
          className="font-mono"
          onClick={() => go({ name: "mock", draft: id })}
        >
          {draft.graphql ? nameText(mockFile(draft)) : draft.url || draft.id}
        </LinkButton>
      </Cell>
      <Cell colSpan={2}>
        <Chip tone="accent">{t("neverSaved")}</Chip>
      </Cell>
    </tr>
  );
}

function MockRow({
  mock,
  unsaved,
  isStale,
}: {
  mock: MockFile;
  unsaved: boolean;
  isStale: boolean;
}) {
  const { t } = useTranslation("mocks");
  const { warnings, generated } = useProject();
  const resource = generated[mock.id];
  const { go } = useNavigation();
  const hasWarning = warnings.some(({ file }) =>
    file.endsWith(`${mock.id}.yaml`),
  );
  return (
    <tr>
      <Cell>
        <EndpointMethod {...mock} />
      </Cell>
      <Cell>
        <LinkButton
          className="font-mono [overflow-wrap:anywhere]"
          onClick={() => go({ name: "mock", draft: mock.id })}
        >
          {nameText(mock)}
        </LinkButton>
        <div className="flex flex-wrap items-center gap-1.5 text-muted text-xs">
          {mock.graphql && <span className="font-mono">{urlText(mock)}</span>}
          <span className="font-mono">{mock.id}</span>
          {typeof mock.url !== "string" && <Chip>{t("regex")}</Chip>}
          {resource !== undefined && (
            <Chip>{t("fromResource", { resource })}</Chip>
          )}
          {unsaved && <Chip tone="accent">{t("unsaved")}</Chip>}
          {isStale && (
            <button
              type="button"
              title={t("seeDifference")}
              onClick={() => go({ name: "drift", mock: mock.id })}
            >
              <Chip tone="warning">{t("stale")}</Chip>
            </button>
          )}
          {hasWarning && <Chip tone="warning">{t("hasWarning")}</Chip>}
        </div>
      </Cell>
      <Cell className="text-soft">
        {t("matchers", { count: mock.matchers?.length ?? 0 })}
      </Cell>
      <Cell>
        <OverrideChips mock={mock} />
      </Cell>
    </tr>
  );
}

export function MocksPage() {
  const { t } = useTranslation(["mocks", "common", "layout", "projects"]);
  const { mocks, warnings, problems } = useProject();
  const { open, openNew, takenIds } = useDrafts();
  const { go } = useNavigation();
  const stale = new Set(
    useDrifts()
      .filter(({ check }) => check.result === "changed")
      .map(({ mock }) => mock),
  );
  const [wanted, setWanted] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [pasting, setPasting] = useState(false);
  const text = wanted.trim().toLowerCase();
  const isShown = (...words: string[]) =>
    words.join(" ").toLowerCase().includes(text);
  const all = [
    ...mocks,
    ...Object.values(open).flatMap(({ draft }) => (draft.base ? [] : [draft])),
  ];
  const known = kinds.filter((value) =>
    all.some((item) => kindOf(item) === value),
  );
  const isMixed = known.length > 1;
  const isOfKind = (item: MockFile | MockDraft) =>
    !isMixed || kind === "all" || kindOf(item) === kind;
  const shown = mocks.filter(
    (mock) =>
      isOfKind(mock) &&
      isShown(
        mock.websocket ? "WS" : mock.method,
        urlText(mock),
        nameText(mock),
        mock.id,
      ),
  );
  const added = Object.entries(open).filter(
    ([, { draft }]) =>
      !draft.base &&
      isOfKind(draft) &&
      isShown(
        draft.websocket ? "WS" : draft.method,
        draft.url,
        draft.graphql?.operation ?? "",
        draft.id,
      ),
  );
  const isEmpty = mocks.length === 0 && added.length === 0 && text === "";
  const actions = (
    <>
      <Button onClick={() => go({ name: "import" })}>
        <FileInput size={14} aria-hidden />
        {t("import")}
      </Button>
      <Button onClick={() => setPasting(true)}>
        <ClipboardPaste size={14} aria-hidden />
        {t("fromCurl")}
      </Button>
      <Button onClick={() => openNew(newGraphqlMock(mocks, takenIds))}>
        <Plus size={14} aria-hidden />
        {t("newGraphql")}
      </Button>
      <Button onClick={() => openNew(newWebsocketMock(takenIds))}>
        <Plus size={14} aria-hidden />
        {t("newWebsocket")}
      </Button>
      <Button look="primary" onClick={() => openNew(newMock(takenIds))}>
        <Plus size={14} aria-hidden />
        {t("newMock")}
      </Button>
    </>
  );
  return (
    <>
      <PageHeader title={t("layout:mocks")}>{!isEmpty && actions}</PageHeader>
      {problems.length > 0 && (
        <Notice tone="failed" title={t("projects:problems")}>
          <ProblemList problems={problems} />
        </Notice>
      )}
      <OverridesNotice />
      {isEmpty ? (
        <EmptyCard title={t("empty")} actions={actions}>
          {t("emptyHelp")}
        </EmptyCard>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              aria-label={t("common:search")}
              placeholder={t("searchHint")}
              className="max-w-[320px]"
              value={wanted}
              onChange={({ target }) => setWanted(target.value)}
            />
            {isMixed && (
              <Segmented<Kind>
                label={t("kind")}
                value={kind}
                options={(["all", ...known] as const).map((value) => ({
                  value,
                  label: t(`kinds.${value}`),
                }))}
                onChange={setKind}
              />
            )}
          </div>
          <Table aria-label={t("layout:mocks")}>
            <thead>
              <tr>
                <HeadCell className="w-[82px]">{t("method")}</HeadCell>
                <HeadCell>{t("url")}</HeadCell>
                <HeadCell className="w-[110px]">{t("conditions")}</HeadCell>
                <HeadCell className="w-[42%]">{t("answer")}</HeadCell>
              </tr>
            </thead>
            <tbody>
              {added.map(([id, { draft }]) => (
                <NewMockRow key={id} id={id} draft={draft} />
              ))}
              {shown.map((mock) => {
                const kept = open[mock.id];
                return (
                  <MockRow
                    key={mock.id}
                    mock={mock}
                    isStale={stale.has(mock.id)}
                    unsaved={kept !== undefined && isUnsaved(kept.draft)}
                  />
                );
              })}
            </tbody>
          </Table>
          {shown.length + added.length === 0 && <p>{t("notFound")}</p>}
        </>
      )}
      {warnings.length > 0 && (
        <Notice tone="warning" title={t("projects:warnings")}>
          <ProblemList problems={warnings} />
        </Notice>
      )}
      {pasting && (
        <CurlDialog
          title={t("fromCurl")}
          action={t("newMock")}
          onClose={() => setPasting(false)}
          onRead={(request) =>
            openNew(mockOf(request, takenIds), {
              request: testRequestOf(request),
            })
          }
        />
      )}
    </>
  );
}
