import { endpointKey, type MockFile } from "@mockvia/schema";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardPaste, Copy, Plus, Save, Trash2 } from "lucide-react";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { useProject } from "../../app/project.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input } from "../../components/ui/input.js";
import { Menu, MenuItem } from "../../components/ui/menu.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import {
  copyOf,
  kindOf,
  matcherOf,
  moved,
  sampleRequest,
  sentRequest,
  type TestRequest,
  templatesOf,
  testRequestOf,
  withMatcher,
  withoutResponse,
  withResponse,
} from "../../model/changes.js";
import {
  type DraftProblem,
  draftProblems,
  isUnsaved,
  type MatcherDraft,
  type MockDraft,
  mockDraft,
  mockFile,
  type ResponseDraft,
  responseFile,
} from "../../model/draft.js";
import { conditionsOf } from "../../model/rows.js";
import { templateNamesOf } from "../../model/suggestions.js";
import { StaleNotice } from "../drift/stale-notice.js";
import { useChecks } from "../projects/checks.js";
import { CurlDialog } from "./curl-dialog.js";
import { type OpenMock, type Selection, useDrafts } from "./drafts.js";
import type { WireSource } from "./flow-parts.js";
import { KindProvider } from "./kind-context.js";
import { MatcherTabs } from "./matcher-editor.js";
import { MatcherList } from "./matcher-list.js";
import { OverrideChips } from "./mocks-page.js";
import { ResponseTabs, ResponseTop } from "./response-editor.js";
import { SendCard } from "./send-message.js";
import { TestPanel } from "./test-panel.js";
import { UrlBar } from "./url-bar.js";
import { WireEditor } from "./wire-editor.js";

type FlowView = "wires" | "list";

function isSameFile(left: MockFile, right: MockFile): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function firstSelection({
  matchers: [matcher],
  responses: [response],
}: MockDraft): Selection | undefined {
  if (matcher) return { type: "matcher", key: matcher.key };
  return response && { type: "response", key: response.key };
}

function useProblemText() {
  const { t } = useTranslation("editor");
  return (problem: DraftProblem): string => {
    switch (problem.code) {
      case "order":
        return t("problems.order");
      case "duplicateId":
        return t("problems.duplicateId", { id: problem.id });
      case "duplicateRow":
        return t("problems.duplicateRow", { ...problem });
      case "matcherJson":
        return t("problems.matcherJson", { ...problem });
      case "message": {
        const message = t("message", { position: problem.position });
        return `${problem.response}, ${message}: ${t(`problems.${problem.problem}`)}`;
      }
      default:
        return `${problem.response}: ${t(`problems.${problem.code}`)}`;
    }
  };
}

function PartTop({
  title,
  id,
  taken,
  onRename,
  children,
}: {
  title: string;
  id: string;
  taken: readonly string[];
  onRename(id: string): void;
  children: React.ReactNode;
}) {
  const checks = useChecks();
  const problem = checks.id(id, taken);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="font-semibold">{title}</h2>
      <Input
        aria-label={title}
        className="max-w-[200px] font-mono"
        value={id}
        aria-invalid={problem !== undefined}
        onChange={({ target }) => onRename(target.value)}
      />
      {problem && <FieldProblem>{problem}</FieldProblem>}
      <span className="flex-1" />
      {children}
    </div>
  );
}

interface PartsProps {
  draft: MockDraft;
  selection: Selection | undefined;
  onChange(draft: MockDraft, selection?: Selection | undefined): void;
}

function SelectedPart({ draft, selection, onChange }: PartsProps) {
  const { t } = useTranslation(["editor", "common"]);
  const { stores } = useProject();
  const { matchers, responses, store } = draft;
  const matcher =
    selection?.type === "matcher"
      ? matchers.find(({ key }) => key === selection.key)
      : undefined;
  const response =
    selection?.type === "response"
      ? responses.find(({ key }) => key === selection.key)
      : undefined;
  const templateValues = useMemo(
    () => templateNamesOf(draft, stores),
    [draft, stores],
  );
  const changeMatcher = (next: MatcherDraft) =>
    onChange({
      ...draft,
      matchers: matchers.map((other) =>
        other.key === next.key ? next : other,
      ),
    });
  const changeResponse = (key: number, change: Partial<ResponseDraft>) =>
    onChange({
      ...draft,
      responses: responses.map((other) =>
        other.key === key ? { ...other, ...change } : other,
      ),
    });
  if (matcher) {
    return (
      <Card
        aria-label={t("matcher")}
        className="flex min-w-0 flex-col gap-2.5 p-3"
      >
        <PartTop
          title={t("matcher")}
          id={matcher.id}
          taken={matchers
            .filter(({ key }) => key !== matcher.key)
            .map(({ id }) => id)}
          onRename={(id) => changeMatcher({ ...matcher, id })}
        >
          <Button
            size="small"
            onClick={() => {
              const next = withMatcher(draft, matcher);
              onChange(next.draft, { type: "matcher", key: next.matcher.key });
            }}
          >
            <Copy size={13} aria-hidden />
            {t("common:duplicate")}
          </Button>
          <Button
            size="small"
            look="danger"
            onClick={() => {
              const next = {
                ...draft,
                matchers: matchers.filter(({ key }) => key !== matcher.key),
              };
              onChange(next, firstSelection(next));
            }}
          >
            <Trash2 size={13} aria-hidden />
            {t("common:delete")}
          </Button>
        </PartTop>
        <MatcherTabs
          key={matcher.key}
          matcher={matcher}
          store={store}
          onChange={changeMatcher}
        />
      </Card>
    );
  }
  if (response) {
    const change = (next: Partial<ResponseDraft>) =>
      changeResponse(response.key, next);
    return (
      <Card
        aria-label={t("response")}
        className="flex min-w-0 flex-col gap-2.5 p-3"
      >
        <PartTop
          title={t("response")}
          id={response.id}
          taken={responses
            .filter(({ key }) => key !== response.key)
            .map(({ id }) => id)}
          onRename={(id) => change({ id })}
        >
          <Button
            size="small"
            onClick={() => {
              const next = withResponse(
                draft,
                `${response.id}-copy`,
                responseFile(response),
              );
              onChange(next.draft, {
                type: "response",
                key: next.response.key,
              });
            }}
          >
            <Copy size={13} aria-hidden />
            {t("common:duplicate")}
          </Button>
          <Button
            size="small"
            look="danger"
            onClick={() => {
              const next = withoutResponse(draft, response.key);
              onChange(next, firstSelection(next));
            }}
          >
            <Trash2 size={13} aria-hidden />
            {t("common:delete")}
          </Button>
        </PartTop>
        <ResponseTop response={response} onChange={change} />
        <ResponseTabs
          key={response.key}
          response={response}
          store={store}
          names={templateValues}
          onChange={change}
        />
      </Card>
    );
  }
  return <p className="text-soft">{t("nothingSelected")}</p>;
}

function useTestReply(draft: MockDraft, request: TestRequest, ready: boolean) {
  const { path } = useProject();
  const test = useMemo(() => {
    const headers = Object.fromEntries(
      Object.entries(conditionsOf(request.headers)).map(([name, value]) => [
        name,
        String(value),
      ]),
    );
    return {
      path,
      mock: mockFile(draft),
      previousId: draft.base?.id ?? null,
      request: { ...sentRequest(request), headers },
    };
  }, [draft, path, request]);
  const { data, error } = useProjectQuery("mock.test", useDeferredValue(test), {
    enabled: ready,
    placeholderData: (before: unknown) => before as never,
  });
  return { reply: ready && !error ? data : undefined, error };
}

function OpenMockPage({
  id,
  file,
  opened,
}: {
  id: string;
  file: MockFile | undefined;
  opened: OpenMock;
}) {
  const { t } = useTranslation(["mocks", "common", "editor", "flow"]);
  const { path, mocks, generated } = useProject();
  const { set, drop, rename, openNew, takenIds } = useDrafts();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const queries = useQueryClient();
  const problemText = useProblemText();
  const [view, setView] = useState<FlowView>("wires");
  const [saveError, setSaveError] = useState<{ error: unknown }>();
  const [changedPresets, setChangedPresets] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [saving, setSaving] = useState(false);
  const part = useRef<HTMLDivElement>(null);

  const { draft } = opened;
  const { base, matchers } = draft;
  const kind = kindOf(draft);
  const madeFrom = base && generated[base.id];
  const dataFrom = Object.values(base?.responses ?? {}).find(
    ({ resource }) => resource !== undefined,
  )?.resource;
  const selection = opened.selection ?? firstSelection(draft);
  const request = opened.request ?? sampleRequest(draft);
  const unsaved = isUnsaved(draft);
  const problems = draftProblems(draft);
  const ownIds = [draft.id, base?.id];
  const otherIds = takenIds.filter(
    (other, index) =>
      !ownIds.includes(other) || takenIds.indexOf(other) !== index,
  );
  const { reply, error } = useTestReply(draft, request, problems.length === 0);
  const twin = mocks.find(
    (mock) =>
      mock.id !== base?.id &&
      endpointKey(mock) === endpointKey(mockFile(draft)),
  );
  const isChangedElsewhere =
    unsaved &&
    base !== undefined &&
    (file === undefined || !isSameFile(base, file));

  const change: PartsProps["onChange"] = (next, nextSelection) =>
    set(id, {
      ...opened,
      draft: next,
      selection: nextSelection ?? selection,
    });

  const save = async () => {
    setSaveError(undefined);
    setSaving(true);
    try {
      const mock = mockFile(draft);
      const saved = await call("mock.save", { path, mock, base: base ?? null });
      await queries.invalidateQueries({ queryKey: [path, "project.read"] });
      setChangedPresets(saved.changedPresets);
      rename(id, mock.id, mock);
      go({ name: "mock", draft: mock.id });
    } catch (failure) {
      setSaveError({ error: failure });
    }
    setSaving(false);
  };
  const remove = () =>
    attempt(async () => {
      setDeleting(false);
      if (base && file) await call("mock.delete", { path, id: base.id });
      drop(id);
      go({ name: "mocks" });
      await queries.invalidateQueries({ queryKey: [path, "project.read"] });
    });

  const { data: coverage } = useProjectQuery("coverage.read", { path });
  const counted = coverage?.mocks.find(({ mock }) => mock === base?.id);
  const isCounting = coverage?.mocks.some(({ wires }) =>
    wires.some(({ count }) => count > 0),
  );

  const flow = {
    coverage: isCounting ? counted : undefined,
    draft,
    reply,
    selection,
    onSelect: (next: Selection) => {
      set(id, { ...opened, selection: next });
      part.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
    onWire: (from: WireSource, response: number | undefined) => {
      if (from === "default") return change({ ...draft, fallback: response });
      if (from === "connect") {
        return change({ ...draft, websocket: { connect: response } });
      }
      change({
        ...draft,
        matchers: matchers.map((other) =>
          other.key === from ? { ...other, response } : other,
        ),
      });
    },
    onMove: (from: number, to: number) =>
      change({ ...draft, matchers: moved(matchers, from, to) }),
  };

  return (
    <KindProvider value={kind}>
      <PageHeader
        title={draft.id}
        above={
          <LinkButton onClick={() => go({ name: "mocks" })}>
            {t("backToMocks")}
          </LinkButton>
        }
      >
        {unsaved && (
          <Chip tone="accent">{t(base ? "unsaved" : "neverSaved")}</Chip>
        )}
        {base && unsaved && (
          <Button onClick={() => drop(id)}>{t("discard")}</Button>
        )}
        {base && (
          <Button onClick={() => openNew(copyOf(mockFile(draft), takenIds))}>
            <Copy size={14} aria-hidden />
            {t("common:duplicate")}
          </Button>
        )}
        {madeFrom === undefined && (
          <Button look="danger" onClick={() => setDeleting(true)}>
            <Trash2 size={14} aria-hidden />
            {t("common:delete")}
          </Button>
        )}
        <Button
          look="primary"
          disabled={!unsaved || saving || problems.length > 0}
          onClick={save}
        >
          <Save size={14} aria-hidden />
          {t("common:save")}
        </Button>
      </PageHeader>
      {isChangedElsewhere && (
        <Notice
          tone="warning"
          title={t(file ? "changedElsewhere" : "deletedElsewhere")}
        >
          <div className="flex gap-1.5">
            <Button size="small" onClick={() => drop(id)}>
              {t(file ? "useFile" : "discard")}
            </Button>
            <Button
              size="small"
              onClick={() =>
                set(id, { ...opened, draft: { ...draft, base: file } })
              }
            >
              {t("keepMine")}
            </Button>
          </div>
        </Notice>
      )}
      {saveError && (
        <Notice tone="failed" title={t("cannotSave")}>
          <FailureText error={saveError.error} />
        </Notice>
      )}
      {problems.length > 0 && (
        <Notice tone="failed" title={t("fixBeforeSave")}>
          <ul className="list-disc pl-4">
            {problems.map((problem) => (
              <li key={problemText(problem)}>{problemText(problem)}</li>
            ))}
          </ul>
        </Notice>
      )}
      {changedPresets.length > 0 && (
        <Notice
          tone="warning"
          title={t("changedPresets", { names: changedPresets.join(", ") })}
        />
      )}
      {twin && (
        <Notice
          tone="warning"
          title={t(draft.graphql ? "sameOperation" : "sameUrl", {
            mock: twin.id,
          })}
        />
      )}
      {madeFrom !== undefined && (
        <p className="text-soft">
          {t("fromResourceHelp", { resource: madeFrom })}
        </p>
      )}
      {file && <StaleNotice mock={file} />}
      <UrlBar
        draft={draft}
        takenIds={otherIds}
        onChange={(next) => change(next)}
      />
      {file && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-soft">{t("overrideNow")}</span>
          <OverrideChips mock={file} />
          <span className="flex-1" />
          {!file.websocket && (
            <Button
              size="small"
              onClick={() => go({ name: "drift", mock: file.id })}
            >
              {t("checkMock")}
            </Button>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-3 min-[1180px]:grid-cols-[minmax(0,1fr)_350px]">
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="small"
              onClick={() => {
                const next = withMatcher(draft);
                change(next.draft, { type: "matcher", key: next.matcher.key });
              }}
            >
              <Plus size={13} aria-hidden />
              {t("flow:addMatcher")}
            </Button>
            <Button size="small" onClick={() => setPasting(true)}>
              <ClipboardPaste size={13} aria-hidden />
              {t("flow:matcherFromCurl")}
            </Button>
            <Menu
              trigger={
                <Button size="small">
                  <Plus size={13} aria-hidden />
                  {t("flow:addResponse")}
                </Button>
              }
            >
              {templatesOf(draft).map(([name, template]) => (
                <MenuItem
                  key={name}
                  onClick={() => {
                    const next = withResponse(draft, name, template);
                    change(next.draft, {
                      type: "response",
                      key: next.response.key,
                    });
                  }}
                >
                  {t(`flow:templates.${name}`)}
                </MenuItem>
              ))}
            </Menu>
            <span className="flex-1" />
            {isCounting && (
              <Button
                size="small"
                title={t("flow:countAgainHelp")}
                onClick={() => attempt(() => call("coverage.start", { path }))}
              >
                {t("flow:countAgain")}
              </Button>
            )}
            <Segmented<FlowView>
              label={t("flow:view")}
              value={view}
              options={[
                { value: "wires", label: t("flow:wires") },
                { value: "list", label: t("flow:list") },
              ]}
              onChange={setView}
            />
          </div>
          {view === "wires" ? (
            <WireEditor {...flow} />
          ) : (
            <MatcherList {...flow} />
          )}
          <div ref={part} className="scroll-mb-4">
            <SelectedPart
              draft={draft}
              selection={selection}
              onChange={change}
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <TestPanel
            mock={draft.id}
            request={request}
            reply={reply}
            error={error}
            blocked={problems.length > 0}
            onChange={(next) => set(id, { ...opened, request: next })}
            onKeep={
              request.graphql &&
              ((body) =>
                set(id, {
                  ...opened,
                  draft: { ...draft, check: { ...draft.check, body } },
                  request,
                }))
            }
            onFill={() => {
              const matcher =
                selection?.type === "matcher"
                  ? matchers.find(({ key }) => key === selection.key)
                  : undefined;
              set(id, { ...opened, request: sampleRequest(draft, matcher) });
            }}
          />
          {file?.websocket && <SendCard mock={file} />}
        </div>
      </div>
      {deleting && (
        <Dialog
          title={t("deleteTitle", { mock: draft.id })}
          onClose={() => setDeleting(false)}
          footer={
            <>
              <Button onClick={() => setDeleting(false)}>
                {t("common:cancel")}
              </Button>
              <Button look="danger" onClick={remove}>
                {t("common:delete")}
              </Button>
            </>
          }
        >
          <p>
            {base && dataFrom !== undefined
              ? t("deleteOverlayHelp", { resource: dataFrom })
              : t(base ? "deleteHelp" : "deleteNewHelp")}
          </p>
        </Dialog>
      )}
      {pasting && (
        <CurlDialog
          title={t("flow:matcherFromCurl")}
          action={t("flow:addMatcher")}
          onClose={() => setPasting(false)}
          onRead={(read) => {
            const added = withMatcher(draft);
            const matcher = {
              ...matcherOf(read, added.matcher.id, kind),
              key: added.matcher.key,
            };
            set(id, {
              draft: { ...draft, matchers: [...matchers, matcher] },
              selection: { type: "matcher", key: matcher.key },
              request: testRequestOf(read, kind),
            });
          }}
        />
      )}
    </KindProvider>
  );
}

export function MockPage({ id }: { id: string }) {
  const { t } = useTranslation("mocks");
  const { mocks } = useProject();
  const { open } = useDrafts();
  const { go } = useNavigation();
  const file = mocks.find((mock) => mock.id === id);
  const fresh = useMemo(() => file && { draft: mockDraft(file) }, [file]);
  const kept = open[id];
  const isOutdated =
    kept?.draft.base !== undefined &&
    !isUnsaved(kept.draft) &&
    (!file || !isSameFile(kept.draft.base, file));
  const opened = kept && !isOutdated ? kept : fresh;
  if (!opened) {
    return (
      <EmptyCard
        title={t("gone", { mock: id })}
        actions={
          <Button look="primary" onClick={() => go({ name: "mocks" })}>
            {t("backToMocks")}
          </Button>
        }
      >
        {t("goneHelp")}
      </EmptyCard>
    );
  }
  return <OpenMockPage id={id} file={file} opened={opened} />;
}
