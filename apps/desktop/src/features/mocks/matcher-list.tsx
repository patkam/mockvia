import { ArrowDown, ArrowUp, Check, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { classNames } from "../../components/ui/class-names.js";
import { Select } from "../../components/ui/select.js";
import { StatusChip } from "../../components/ui/status-chip.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import {
  endsOf,
  type FlowProps,
  isDefaultChosen,
  isResponseUsed,
  timesUsed,
  tryStateOf,
  type WireSource,
  warningOf,
} from "./flow-parts.js";
import { useResponseName, useStatusOf } from "./response-name.js";
import { useSentence } from "./sentence.js";

const noResponse = "none";

export function MatcherList({
  draft,
  reply,
  selection,
  coverage,
  onSelect,
  onWire,
  onMove,
}: FlowProps) {
  const { t } = useTranslation("flow");
  const nameOf = useResponseName();
  const statusOf = useStatusOf();
  const sentenceOf = useSentence();
  const { matchers, responses } = draft;
  const idOf = (key: number | undefined) =>
    responses.find((response) => response.key === key)?.id;
  const uses = (
    matcher: string | null,
    response: number | undefined,
    isConnect = false,
  ) => {
    const count = timesUsed(coverage, matcher, idOf(response), isConnect);
    return (
      count !== undefined && (
        <span className="text-[11px] text-muted">
          {count === 0 ? t("neverUsed") : t("timesUsed", { count })}
        </span>
      )
    );
  };
  const choose = (
    matcher: WireSource,
    label: string,
    response: number | undefined,
  ) => (
    <Select
      label={label}
      className="w-full"
      value={response === undefined ? noResponse : String(response)}
      options={[
        { value: noResponse, label: t("nothing") },
        ...responses.map((item) => ({
          value: String(item.key),
          label: `${statusOf(item)} ${nameOf(item)}`,
        })),
      ]}
      onChange={(value) =>
        onWire(matcher, value === noResponse ? undefined : Number(value))
      }
    />
  );
  return (
    <div className="flex flex-col gap-2.5">
      <Table aria-label={t("matchers")}>
        <thead>
          <tr>
            <HeadCell className="w-[84px]">{t("order")}</HeadCell>
            <HeadCell>{t("when")}</HeadCell>
            <HeadCell className="w-[38%]">{t("respondWith")}</HeadCell>
          </tr>
        </thead>
        <tbody>
          {matchers.map((matcher, index) => {
            const tried = tryStateOf(reply, matcher);
            const warning = warningOf(matcher);
            return (
              <tr
                key={matcher.key}
                className={tried === "matched" ? "bg-accent-soft" : undefined}
              >
                <Cell className="whitespace-nowrap px-1.5">
                  <span className="inline-block w-4 text-center text-muted">
                    {index + 1}
                  </span>
                  <Button
                    look="quiet"
                    size="small"
                    className="px-1"
                    disabled={index === 0}
                    aria-label={t("moveUp", { name: matcher.id })}
                    onClick={() => onMove(index, index - 1)}
                  >
                    <ArrowUp size={13} aria-hidden />
                  </Button>
                  <Button
                    look="quiet"
                    size="small"
                    className="px-1"
                    disabled={index === matchers.length - 1}
                    aria-label={t("moveDown", { name: matcher.id })}
                    onClick={() => onMove(index, index + 1)}
                  >
                    <ArrowDown size={13} aria-hidden />
                  </Button>
                </Cell>
                <Cell>
                  <span className="flex items-center gap-1.5">
                    <LinkButton
                      className={classNames(
                        selection?.key === matcher.key && "font-semibold",
                      )}
                      onClick={() =>
                        onSelect({ type: "matcher", key: matcher.key })
                      }
                    >
                      {matcher.id}
                    </LinkButton>
                    {tried === "matched" && (
                      <Check size={13} aria-label={t("matched")} />
                    )}
                    {tried === "missed" && (
                      <X size={13} aria-label={t("missed")} />
                    )}
                    {warning && <Chip tone="warning">{t(warning)}</Chip>}
                  </span>
                  <span className="block text-[11px] text-muted [overflow-wrap:anywhere]">
                    {sentenceOf(matcher)}
                  </span>
                </Cell>
                <Cell>
                  {choose(
                    matcher.key,
                    t("respondTo", { name: matcher.id }),
                    matcher.response,
                  )}
                  {uses(matcher.id, matcher.response)}
                </Cell>
              </tr>
            );
          })}
          {endsOf(draft).map(({ source, title, wired, response }) => (
            <tr
              key={source}
              className={
                isDefaultChosen(reply, source) ? "bg-accent-soft" : undefined
              }
            >
              <Cell />
              <Cell>{t(wired)}</Cell>
              <Cell>
                {choose(source, t("respondTo", { name: t(title) }), response)}
                {uses(null, response, source === "connect")}
              </Cell>
            </tr>
          ))}
        </tbody>
      </Table>
      <ul aria-label={t("responses")} className="flex flex-wrap gap-2">
        {responses.map((response) => (
          <li
            key={response.key}
            className={classNames(
              "flex items-center gap-1.5 rounded border bg-surface px-2 py-1",
              reply?.match.response === response.id
                ? "border-accent"
                : "border-line",
            )}
          >
            <StatusChip status={statusOf(response)} />
            <LinkButton
              onClick={() => onSelect({ type: "response", key: response.key })}
            >
              {nameOf(response)}
            </LinkButton>
            {!isResponseUsed(draft, response.key) && <Chip>{t("unused")}</Chip>}
          </li>
        ))}
      </ul>
    </div>
  );
}
