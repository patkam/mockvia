import { translate } from "@mockvia/messages";
import type { MethodResults, ParamsOf } from "@mockvia/protocol";
import { endpointText, urlPathProblem } from "@mockvia/schema";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { EngineText, FailureText, useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { useProject } from "../../app/project.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { Field } from "../../components/ui/field.js";
import { Input, SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Cell, Table } from "../../components/ui/table.js";
import { Tick } from "../../components/ui/tick.js";
import { pathsIn } from "../../model/paths.js";
import { EndpointName } from "../mocks/endpoint.js";

type Preview = MethodResults["import.read"];
type HarChoices = NonNullable<ParamsOf<"import.read">["har"]>;
type ImportedMock = Preview["mocks"][number];

interface Choices {
  usesBasePath?: boolean;
  har?: HarChoices;
  graphql?: { url: string };
}

interface Opened {
  location: string;
  choices: Choices;
  preview: Preview;
}

interface Result {
  saved: MethodResults["import.save"];
  opened: Opened;
  chosen: ReadonlySet<string>;
}

const nameOf = ({ mock }: ImportedMock) => endpointText(mock);

const driftKeys: Partial<Record<Preview["kind"], "openapi" | "graphql">> = {
  openapi: "openapi",
  swagger: "openapi",
  graphql: "graphql",
};

const isNew = ({ replaces }: ImportedMock) => replaces === null;

const idsOf = (mocks: readonly ImportedMock[]) =>
  mocks.map(({ mock }) => mock.id);

function PlaceList({
  items,
}: {
  items: readonly { place: string; message: string }[];
}) {
  return (
    <ul className="flex flex-col gap-0.5 text-xs">
      {items.map(({ place, message }) => (
        <li key={`${place} ${message}`} className="[overflow-wrap:anywhere]">
          <code className="font-mono">{place}</code>{" "}
          <EngineText text={message} />
        </li>
      ))}
    </ul>
  );
}

function Problems({ problems }: Pick<Preview, "problems">) {
  const { t } = useTranslation("import");
  if (problems.length === 0) return null;
  return (
    <Notice tone="warning" title={t("problems", { count: problems.length })}>
      <PlaceList items={problems} />
    </Notice>
  );
}

function Summary({ result }: { result: Result }) {
  const { t } = useTranslation("import");
  const { path, project } = useProject();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const [isSource, setIsSource] = useState(false);
  const {
    saved: { added, replaced, changedPresets },
    opened: { location, preview },
    chosen,
  } = result;
  const left = preview.mocks.filter(({ mock }) => !chosen.has(mock.id));
  const existing = left.filter((item) => !isNew(item)).length;
  const lines = [
    added.length > 0 && t("added", { count: added.length }),
    replaced.length > 0 && t("replaced", { count: replaced.length }),
    existing > 0 && t("skippedExisting", { count: existing }),
    left.length > existing &&
      t("skippedChoice", { count: left.length - existing }),
  ].filter((line) => line !== false);
  const noted = preview.mocks.filter(
    ({ mock, notes }) => chosen.has(mock.id) && notes.length > 0,
  );
  const driftKey = driftKeys[preview.kind];
  const canUse =
    driftKey !== undefined && project[driftKey] !== location && !isSource;
  return (
    <>
      <Notice tone="passed" title={t("done")}>
        <ul>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-1.5">
          <Button size="small" onClick={() => go({ name: "mocks" })}>
            {t("seeMocks")}
          </Button>
          {canUse && (
            <Button
              size="small"
              onClick={async () => {
                const changes = { [driftKey]: location };
                setIsSource(
                  await attempt(() =>
                    call("project.update", { path, changes }),
                  ),
                );
              }}
            >
              {t("useForDrift")}
            </Button>
          )}
          {isSource && <span>{t("usedForDrift")}</span>}
        </div>
      </Notice>
      {changedPresets.length > 0 && (
        <Notice
          tone="warning"
          title={t("changedPresets", { names: changedPresets.join(", ") })}
        />
      )}
      {noted.length > 0 && (
        <Notice tone="warning" title={t("notes", { count: noted.length })}>
          <PlaceList
            items={noted.flatMap((item) =>
              item.notes.map((message) => ({ place: nameOf(item), message })),
            )}
          />
        </Notice>
      )}
      <Problems problems={preview.problems} />
    </>
  );
}

function HarFilters({
  summary: { hosts, pageFiles, mergeable, mergesIds },
  paths,
  onChange,
}: {
  summary: NonNullable<Preview["har"]>;
  paths: readonly string[];
  onChange(changes: HarChoices): Promise<boolean>;
}) {
  const { t } = useTranslation("import");
  const wanted = hosts.filter(({ isChosen }) => isChosen);
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      {hosts.length > 1 && (
        <Field label={t("hosts")}>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {hosts.map(({ name, count, isChosen }) => (
              <Tick
                key={name}
                label={`${name} (${count})`}
                checked={isChosen}
                onChange={(isAdded) => {
                  const names = wanted.map((host) => host.name);
                  onChange({
                    hosts: isAdded
                      ? [...names, name]
                      : names.filter((other) => other !== name),
                  });
                }}
              />
            ))}
          </div>
        </Field>
      )}
      <Field label={t("paths")} help={t("pathsHelp")}>
        <SavedInput
          aria-label={t("paths")}
          className="max-w-[320px] font-mono"
          placeholder="/api"
          value={paths.join(", ")}
          onSave={(text) => onChange({ paths: pathsIn(text) })}
        />
      </Field>
      {mergeable.length > 0 && (
        <Tick
          label={t("mergeIds", { urls: mergeable.join(", ") })}
          checked={mergesIds}
          onChange={(merges) => onChange({ mergesIds: merges })}
        />
      )}
      {pageFiles > 0 && (
        <span className="text-muted text-xs">
          {t("pageFiles", { count: pageFiles })}
        </span>
      )}
    </Card>
  );
}

function Endpoints({
  mocks,
  chosen,
  onChoose,
}: {
  mocks: readonly ImportedMock[];
  chosen: ReadonlySet<string>;
  onChoose(chosen: ReadonlySet<string>): void;
}) {
  const { t } = useTranslation("import");
  return (
    <Table aria-label={t("title")}>
      <tbody>
        {mocks.map((item) => {
          const { mock, notes } = item;
          return (
            <tr key={mock.id}>
              <Cell>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    aria-label={t("choose", { name: nameOf(item) })}
                    checked={chosen.has(mock.id)}
                    onChange={({ target }) => {
                      const next = new Set(chosen);
                      if (target.checked) next.add(mock.id);
                      else next.delete(mock.id);
                      onChoose(next);
                    }}
                  />
                  <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">
                    <EndpointName endpoint={mock} />
                  </span>
                </label>
                {notes.map((note) => (
                  <p key={note} className="pl-5 text-muted text-xs">
                    <EngineText text={note} />
                  </p>
                ))}
              </Cell>
              <Cell className="w-[110px] text-soft text-xs">
                {t("responses", { count: Object.keys(mock.responses).length })}
              </Cell>
              <Cell className="w-[110px]">
                {isNew(item) ? (
                  <Chip tone="passed">{t("new")}</Chip>
                ) : (
                  <Chip tone="accent">{t("exists")}</Chip>
                )}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

export function ImportPage() {
  const { t } = useTranslation(["import", "mocks"]);
  const { path } = useProject();
  const { pickFile } = usePlatform();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const id = useId();
  const language = useLanguage();
  const [source, setSource] = useState("");
  const [opened, setOpened] = useState<Opened>();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<{ error: unknown }>();
  const [result, setResult] = useState<Result>();
  const [working, setWorking] = useState<"reading" | "importing">();

  const read = async (location: string, choices: Choices = {}) => {
    setWorking("reading");
    let isRead = true;
    setFailure(undefined);
    setResult(undefined);
    try {
      const preview = await call("import.read", {
        path,
        location,
        ...choices,
      });
      setOpened({ location, choices, preview });
      setChosen(new Set(idsOf(preview.mocks.filter(isNew))));
    } catch (error) {
      setOpened(undefined);
      setFailure({ error });
      isRead = false;
    }
    setWorking(undefined);
    return isRead;
  };
  const pick = async () => {
    const file = await pickFile(t("pickTitle"));
    if (file === undefined) return;
    setSource(file);
    await read(file);
  };
  const save = async (read: Opened) => {
    setWorking("importing");
    await attempt(async () => {
      const mocks = read.preview.mocks
        .map(({ mock }) => mock)
        .filter((mock) => chosen.has(mock.id));
      const saved = await call("import.save", { path, mocks });
      setResult({ saved, opened: read, chosen });
      setOpened(undefined);
    });
    setWorking(undefined);
  };

  const { mocks = [], basePath = "" } = opened?.preview ?? {};
  const existing = idsOf(mocks.filter((item) => !isNew(item)));
  const overwrites =
    existing.length > 0 && existing.every((item) => chosen.has(item));
  return (
    <>
      <PageHeader
        title={t("title")}
        above={
          <LinkButton onClick={() => go({ name: "mocks" })}>
            {t("mocks:backToMocks")}
          </LinkButton>
        }
      />
      <Card className="p-3.5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void read(source.trim());
          }}
        >
          <Field
            label={t("source")}
            htmlFor={`${id}-source`}
            help={t("sourceHelp")}
          >
            <div className="flex w-full max-w-[640px] gap-1.5">
              <Input
                id={`${id}-source`}
                className="font-mono"
                placeholder="https://api.example.com/openapi.json"
                value={source}
                onChange={({ target }) => setSource(target.value)}
              />
              <Button disabled={working !== undefined} onClick={pick}>
                {t("pick")}
              </Button>
              <Button
                type="submit"
                look="primary"
                disabled={working !== undefined || source.trim() === ""}
              >
                {t(working === "reading" ? "reading" : "read")}
              </Button>
            </div>
          </Field>
        </form>
      </Card>
      {failure && (
        <Notice tone="failed" title={t("cannotRead")}>
          <FailureText error={failure.error} />
        </Notice>
      )}
      {result && <Summary result={result} />}
      {opened && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-[15px]">
              {opened.preview.title || t(`kinds.${opened.preview.kind}`)}
            </h2>
            <Chip>{t(`kinds.${opened.preview.kind}`)}</Chip>
            <span className="text-muted text-xs">
              {mocks.length > 0
                ? t("found", { count: mocks.length })
                : t("nothing")}
            </span>
            <span className="flex-1" />
            <Button
              look="primary"
              disabled={working !== undefined || chosen.size === 0}
              onClick={() => save(opened)}
            >
              {working === "importing"
                ? t("importing")
                : t("import", { count: chosen.size })}
            </Button>
          </div>
          {basePath !== "" && (
            <Tick
              label={t("basePath", { path: basePath })}
              checked={opened.preview.usesBasePath}
              onChange={(usesBasePath) =>
                read(opened.location, { usesBasePath })
              }
            />
          )}
          {opened.preview.har && (
            <HarFilters
              summary={opened.preview.har}
              paths={opened.choices.har?.paths ?? []}
              onChange={(changes) => {
                const har = { ...opened.choices.har, ...changes };
                return read(opened.location, { har });
              }}
            />
          )}
          {opened.preview.graphql && (
            <Field label={t("graphqlUrl")} help={t("graphqlUrlHelp")}>
              <SavedInput
                aria-label={t("graphqlUrl")}
                className="max-w-[320px] font-mono"
                value={opened.preview.graphql.url}
                check={(text) => {
                  const problem = urlPathProblem(text);
                  return problem && translate(problem, language);
                }}
                onSave={(url) => read(opened.location, { graphql: { url } })}
              />
            </Field>
          )}
          {existing.length > 0 && (
            <div className="flex flex-col items-start gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span>{t("existing", { count: existing.length })}</span>
                <Segmented
                  label={t("existingAction")}
                  value={overwrites ? "overwrite" : "skip"}
                  options={(["skip", "overwrite"] as const).map((value) => ({
                    value,
                    label: t(value),
                  }))}
                  onChange={(action) => {
                    const others = [...chosen].filter(
                      (item) => !existing.includes(item),
                    );
                    setChosen(
                      new Set(
                        action === "overwrite"
                          ? [...others, ...existing]
                          : others,
                      ),
                    );
                  }}
                />
              </div>
              <span className="text-muted text-xs">{t("overwriteHelp")}</span>
            </div>
          )}
          <Problems problems={opened.preview.problems} />
          {mocks.length > 0 && (
            <>
              <div className="flex gap-1.5">
                <Button
                  size="small"
                  onClick={() => setChosen(new Set(idsOf(mocks)))}
                >
                  {t("all")}
                </Button>
                <Button size="small" onClick={() => setChosen(new Set())}>
                  {t("noneChosen")}
                </Button>
              </div>
              <Endpoints mocks={mocks} chosen={chosen} onChoose={setChosen} />
            </>
          )}
        </>
      )}
    </>
  );
}
