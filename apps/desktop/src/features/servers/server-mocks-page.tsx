import type { MockCoverage } from "@mockvia/engine";
import { endpointText } from "@mockvia/schema";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useProject, useReadOnly } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { Input } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { EndpointMethod, nameText, urlText } from "../mocks/endpoint.js";
import { OverrideChips, OverridesNotice } from "../mocks/mocks-page.js";

function UseCounts({ coverage }: { coverage: MockCoverage }) {
  const { t } = useTranslation(["servers", "mocks"]);
  const uses = [
    ...coverage.wires.map(({ matcher, when, response, count }) => ({
      way: matcher ?? t(when ? "mocks:connect" : "default"),
      response,
      count,
    })),
    ...coverage.overrides.map(({ response, count }) => ({
      way: t("forced"),
      response,
      count,
    })),
  ];
  return (
    <ul className="flex flex-col items-start gap-0.5">
      {uses.map(({ way, response, count }) => (
        <li key={`${way} ${response}`}>
          <Chip tone={count > 0 ? "passed" : "neutral"}>
            {`${way} → ${response}`}
            <strong>{t("times", { count })}</strong>
          </Chip>
        </li>
      ))}
    </ul>
  );
}

export function ServerMocksPage() {
  const { t } = useTranslation(["servers", "layout", "mocks", "common"]);
  const { path, mocks } = useProject();
  const isReadOnly = useReadOnly();
  const language = useLanguage();
  const call = useCall();
  const attempt = useAttempt();
  const { data: coverage } = useProjectQuery("coverage.read", { path });
  const [wanted, setWanted] = useState("");
  const time = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const shown = mocks.filter((mock) =>
    `${mock.method} ${endpointText(mock)} ${mock.id}`
      .toLowerCase()
      .includes(wanted.trim().toLowerCase()),
  );
  return (
    <>
      <PageHeader title={t("layout:mocks")} />
      <OverridesNotice />
      {mocks.length === 0 ? (
        <EmptyCard title={t("empty")}>{t("editHelp")}</EmptyCard>
      ) : (
        <>
          <p className="text-soft">{t("editHelp")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              aria-label={t("common:search")}
              placeholder={t("mocks:searchHint")}
              className="max-w-[320px]"
              value={wanted}
              onChange={({ target }) => setWanted(target.value)}
            />
            {coverage && (
              <span className="text-muted text-xs">
                {t("coverageSince", {
                  time: time.format(new Date(coverage.startedAt)),
                })}
              </span>
            )}
            <Button
              size="small"
              disabled={isReadOnly}
              onClick={() => attempt(() => call("coverage.start", { path }))}
            >
              <RotateCcw size={13} aria-hidden />
              {t("countAgain")}
            </Button>
          </div>
          <Table aria-label={t("layout:mocks")}>
            <thead>
              <tr>
                <HeadCell className="w-[82px]">{t("mocks:method")}</HeadCell>
                <HeadCell>{t("mocks:url")}</HeadCell>
                <HeadCell className="w-[30%]">{t("coverage")}</HeadCell>
                <HeadCell className="w-[36%]">{t("mocks:answer")}</HeadCell>
              </tr>
            </thead>
            <tbody>
              {shown.map((mock) => {
                const counted = coverage?.mocks.find(
                  (item) => item.mock === mock.id,
                );
                return (
                  <tr key={mock.id}>
                    <Cell>
                      <EndpointMethod {...mock} />
                    </Cell>
                    <Cell>
                      <span className="select-text font-mono [overflow-wrap:anywhere]">
                        {nameText(mock)}
                      </span>
                      <span className="block font-mono text-muted text-xs">
                        {mock.graphql && `${urlText(mock)} · `}
                        {mock.id}
                      </span>
                    </Cell>
                    <Cell>{counted && <UseCounts coverage={counted} />}</Cell>
                    <Cell>
                      <OverrideChips mock={mock} />
                    </Cell>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {shown.length === 0 && <p>{t("mocks:notFound")}</p>}
        </>
      )}
    </>
  );
}
