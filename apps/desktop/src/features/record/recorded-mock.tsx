import type { Recorded } from "@mockvia/protocol";
import { conditionsIn, type MockResponse } from "@mockvia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { MethodName } from "../../components/ui/method.js";
import { StatusChip } from "../../components/ui/status-chip.js";
import { Tick } from "../../components/ui/tick.js";
import { sentenceOf } from "../../model/sentence.js";
import { useWords } from "../mocks/sentence.js";
import { BodyText } from "../mocks/test-panel.js";

type RecordedMock = Recorded["mocks"][number];

function ResponseRow({
  id,
  response,
  mock,
}: {
  id: string;
  response: MockResponse;
  mock: RecordedMock["mock"];
}) {
  const { t } = useTranslation("record");
  const [open, setOpen] = useState(false);
  const { status = 200, headers = {}, body } = response;
  const words = useWords();
  const uses = [
    ...(mock.matchers ?? [])
      .filter((matcher) => matcher.response === id)
      .map((matcher) => sentenceOf(conditionsIn(matcher), words)),
    ...(mock.default === id ? [t("default")] : []),
  ];
  const text =
    typeof body === "string" ? body : JSON.stringify(body, undefined, 2);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex min-w-0 items-start gap-2">
        <StatusChip status={status} />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="font-mono text-accent text-xs hover:underline"
        >
          {id}
        </button>
        <span className="min-w-0 text-soft text-xs [overflow-wrap:anywhere]">
          {uses.length > 0 ? uses.join(" · ") : t("unused")}
        </span>
      </div>
      {open && (
        <div className="flex flex-col gap-1.5">
          {Object.entries(headers).map(([name, value]) => (
            <p
              key={name}
              className="select-text font-mono text-xs [overflow-wrap:anywhere]"
            >
              {`${name}: ${[value].flat().join(", ")}`}
            </p>
          ))}
          {text === undefined ? (
            <p className="text-soft text-xs">{t("noBody")}</p>
          ) : (
            <BodyText label={t("bodyOf", { name: id })} text={text} />
          )}
        </div>
      )}
    </li>
  );
}

export interface RecordedCardProps {
  recorded: RecordedMock;
  isChosen: boolean;
  isHidden: boolean;
  onChoose(chosen: boolean): void;
  onHide(hidden: boolean): void;
  onSplit(): void;
}

export function RecordedCard({
  recorded: { mock, added, paths, isMerged, isNew, secrets },
  isChosen,
  isHidden,
  onChoose,
  onHide,
  onSplit,
}: RecordedCardProps) {
  const { t } = useTranslation("record");
  const url = typeof mock.url === "string" ? mock.url : mock.url.regex;
  const canHide = secrets.some(({ hidden }) => hidden) || !isHidden;
  const exposed = secrets.filter(({ hidden }) => !hidden);
  const places = (items: typeof secrets) =>
    items.map(({ place }) => place).join(", ");
  return (
    <Card
      aria-label={`${mock.method} ${url}`}
      className="flex min-w-0 flex-col gap-2 p-3"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Tick
          label={t("choose", { name: mock.id })}
          checked={isChosen}
          onChange={onChoose}
        />
        <span className="select-text font-mono text-xs [overflow-wrap:anywhere]">
          <MethodName method={mock.method} /> {url}
        </span>
        {!isNew && <Chip tone="accent">{t("addsTo")}</Chip>}
        {isMerged && (
          <>
            <span className="text-muted text-xs">
              {t("mergedFrom", { count: paths.length })}
            </span>
            <Button size="small" onClick={onSplit}>
              {t("split")}
            </Button>
          </>
        )}
      </div>
      <ul className="flex flex-col gap-1.5">
        {added.map((id) => (
          <ResponseRow
            key={id}
            id={id}
            mock={mock}
            response={mock.responses[id] as MockResponse}
          />
        ))}
      </ul>
      {secrets.length > 0 && (
        <Notice
          tone="warning"
          title={
            exposed.length > 0
              ? t("exposed", { places: places(exposed) })
              : t("hidden", { places: places(secrets) })
          }
        >
          {canHide && (
            <Tick label={t("hide")} checked={isHidden} onChange={onHide} />
          )}
        </Notice>
      )}
    </Card>
  );
}
