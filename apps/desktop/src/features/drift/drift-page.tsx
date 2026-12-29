import type { DriftFailure } from "@mockvia/protocol";
import { endpointText, type MockFile } from "@mockvia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { useProject } from "../../app/project.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { EndpointName } from "../mocks/endpoint.js";
import { AutoCheckCard } from "./auto-check.js";
import { type Against, type Drift, useDrifts, useTimeText } from "./drifts.js";
import { ResponseDrift } from "./response-drift.js";
import { SampleDialog } from "./sample-dialog.js";

const sides = ["openapi", "live"] as const;
const filters = ["changed", "unchecked", "all"] as const;
type Filter = (typeof filters)[number];

function SideCard({
  against,
  name,
  source,
  drifts,
  failure,
  checking,
  onCheck,
}: {
  against: Against;
  name: Against | "graphql" | "both";
  source: string | undefined;
  drifts: readonly Drift[];
  failure: DriftFailure | undefined;
  checking: Against | undefined;
  onCheck(): void;
}) {
  const { t } = useTranslation("drift");
  const { go } = useNavigation();
  const timeText = useTimeText();
  const times = drifts
    .filter((drift) => drift.against === against)
    .map(({ check }) => check.checkedAt)
    .sort();
  const last = times.at(-1);
  return (
    <Card
      aria-label={t(`check.${name}`)}
      className="flex min-w-0 flex-1 flex-col items-start gap-1.5 p-3"
    >
      {source === undefined ? (
        <>
          <p>{t(against === "openapi" ? "noOpenapi" : "noTarget")}</p>
          <Button
            onClick={() =>
              go({ name: against === "openapi" ? "settings" : "record" })
            }
          >
            {t("setUp")}
          </Button>
        </>
      ) : (
        <>
          <Button
            look="primary"
            disabled={checking !== undefined}
            onClick={onCheck}
          >
            {t(checking === against ? "checking" : `check.${name}`)}
          </Button>
          <code className="font-mono text-xs [overflow-wrap:anywhere]">
            {source}
          </code>
          <span className="text-muted text-xs">
            {last
              ? t("lastCheck", { time: timeText(last) })
              : t("neverChecked")}
          </span>
          {failure && (last === undefined || last < failure.at) && (
            <Notice
              tone="warning"
              title={t("autoFailed", { time: timeText(failure.at) })}
            >
              <ProblemList problems={failure.problems} />
            </Notice>
          )}
        </>
      )}
      {against === "live" && (
        <span className="text-muted text-xs">{t("liveHelp")}</span>
      )}
    </Card>
  );
}

function MockDrift({
  mock,
  drifts,
}: {
  mock: MockFile;
  drifts: readonly Drift[];
}) {
  const { t } = useTranslation("drift");
  const { go } = useNavigation();
  const [sampling, setSampling] = useState(false);
  return (
    <Card
      aria-label={endpointText(mock)}
      className="flex min-w-0 flex-col gap-2.5 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="select-text font-mono text-xs [overflow-wrap:anywhere]">
          <EndpointName endpoint={mock} />
        </span>
        <span className="font-mono text-muted text-xs">{mock.id}</span>
        <span className="flex-1" />
        <Button size="small" onClick={() => setSampling(true)}>
          {t("sample")}
        </Button>
        <Button
          size="small"
          onClick={() => go({ name: "mock", draft: mock.id })}
        >
          {t("openMock")}
        </Button>
      </div>
      <ul className="flex flex-col gap-3">
        {drifts.map((drift) => (
          <ResponseDrift
            key={`${drift.response} ${drift.against}`}
            drift={drift}
            mock={mock}
          />
        ))}
      </ul>
      {sampling && (
        <SampleDialog mock={mock} onClose={() => setSampling(false)} />
      )}
    </Card>
  );
}

export function DriftPage({ mock: only }: { mock?: string | undefined }) {
  const { t } = useTranslation(["drift", "layout"]);
  const { path, project, mocks } = useProject();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const drifts = useDrifts();
  const { current } = useAppState();
  const { data: failures = [] } = useProjectQuery("drift.failures", { path });
  const [filter, setFilter] = useState<Filter>(only ? "all" : "changed");
  const [checking, setChecking] = useState<Against>();
  const inView = mocks.filter(({ id }) => only === undefined || id === only);
  const known = drifts.filter(
    ({ mock }) => only === undefined || mock === only,
  );
  const shown = known.filter(
    ({ check }) => filter === "all" || check.result === filter,
  );
  const { openapi, graphql, proxy } = project;
  const documents = [openapi, graphql].filter((source) => source !== undefined);
  const sources = {
    openapi: documents.length > 0 ? documents.join(", ") : undefined,
    live: proxy?.target,
  };
  const names = {
    openapi: graphql ? (openapi ? "both" : "graphql") : "openapi",
    live: "live",
  } as const;
  const check = async (against: Against) => {
    setChecking(against);
    await attempt(() => call("drift.check", { path, against, mock: only }));
    setChecking(undefined);
  };
  return (
    <>
      <PageHeader title={t("layout:drift")}>
        {only !== undefined && (
          <>
            <span>{t("onlyMock", { mock: only })}</span>
            <LinkButton onClick={() => go({ name: "drift" })}>
              {t("showAll")}
            </LinkButton>
          </>
        )}
      </PageHeader>
      <div className="flex gap-2.5">
        {sides.map((against) => (
          <SideCard
            key={against}
            against={against}
            name={names[against]}
            source={sources[against]}
            drifts={known}
            failure={failures.find((failure) => failure.against === against)}
            checking={checking}
            onCheck={() => check(against)}
          />
        ))}
      </div>
      {only === undefined && current && <AutoCheckCard project={current} />}
      {known.length === 0 ? (
        <EmptyCard title={t("empty")}>{t("emptyHelp")}</EmptyCard>
      ) : (
        <>
          <div>
            <Segmented
              label={t("show")}
              value={filter}
              options={filters.map((value) => {
                const count = known.filter(
                  (drift) => value === "all" || drift.check.result === value,
                ).length;
                return { value, label: `${t(`filters.${value}`)} ${count}` };
              })}
              onChange={setFilter}
            />
          </div>
          {shown.length === 0 && (
            <p>
              {t(
                filter === "unchecked" ? "nothingUnchecked" : "nothingChanged",
              )}
            </p>
          )}
          {inView.map((mock) => {
            const own = shown.filter((drift) => drift.mock === mock.id);
            return (
              own.length > 0 && (
                <MockDrift key={mock.id} mock={mock} drifts={own} />
              )
            );
          })}
        </>
      )}
    </>
  );
}
