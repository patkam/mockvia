import type { LogEntry, LoggedMessage } from "@mockvia/engine";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { LinkButton } from "../../components/ui/button.js";
import { Chip, type Tone } from "../../components/ui/chip.js";
import { TriedList } from "../mocks/test-panel.js";

type Socket = NonNullable<LogEntry["websocket"]>;

const longestShown = 2000;

const outcomeTones: Partial<Record<LogEntry["outcome"], Tone>> = {
  matcher: "passed",
  "no-matcher": "warning",
  override: "accent",
  manual: "accent",
};

export function useAnswerText() {
  const { t } = useTranslation("log");
  return ({
    outcome,
    matcher,
    response,
    isConnect = false,
  }: Pick<LogEntry, "outcome" | "matcher" | "response"> & {
    isConnect?: boolean;
  }) => {
    if (outcome === "matcher") return `${matcher} → ${response}`;
    const name =
      isConnect && outcome === "default"
        ? t("onConnect")
        : t(`outcomes.${outcome}`);
    const isChosen =
      outcome === "default" ||
      outcome === "override" ||
      (outcome === "manual" && response !== undefined);
    return isChosen ? `${name} → ${response}` : name;
  };
}

function MessageRow({
  message,
  onAddMatcher,
}: {
  message: LoggedMessage;
  onAddMatcher: ((text: string) => void) | undefined;
}) {
  const { t } = useTranslation("log");
  const language = useLanguage();
  const answerText = useAnswerText();
  const { from, kind, body, code, reason, outcome, tried = [] } = message;
  const isSent = from === "mock";
  const Icon = isSent ? ArrowDownLeft : ArrowUpRight;
  const time = new Intl.DateTimeFormat(language, {
    timeStyle: "medium",
  }).format(new Date(message.time));
  const isAnswered = outcome !== undefined && outcome !== "no-matcher";
  return (
    <li className="flex gap-1.5 border-line border-b py-1.5 last:border-b-0">
      <Icon
        size={14}
        aria-label={t(isSent ? "fromMock" : "fromApp")}
        className={isSent ? "mt-0.5 text-accent" : "mt-0.5 text-passed"}
      />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="flex flex-wrap items-center gap-1.5 text-muted text-xs">
          <span className="tabular-nums">{time}</span>
          <span>{t(isSent ? "fromMock" : "fromApp")}</span>
          {outcome && (
            <Chip tone={outcomeTones[outcome] ?? "neutral"}>
              {answerText({
                ...message,
                outcome,
                isConnect: message.when === "connect",
              })}
            </Chip>
          )}
        </span>
        {kind === "message" ? (
          <pre className="max-h-[180px] w-full select-text overflow-auto whitespace-pre-wrap font-mono text-xs [overflow-wrap:anywhere]">
            {body?.text === "" ? (
              <span className="text-muted">{t("emptyMessage")}</span>
            ) : (
              body?.text.slice(0, longestShown)
            )}
          </pre>
        ) : (
          <span>
            <Chip tone="failed">{t(`socketActions.${kind}`)}</Chip>
            {kind === "close" && ` ${code} ${reason}`}
          </span>
        )}
        {body && (body.truncated || body.text.length > longestShown) && (
          <span className="text-warning text-xs">
            {t("truncated", { size: body.size })}
          </span>
        )}
        {message.warnings.map((warning) => (
          <span key={warning} className="text-warning text-xs">
            <EngineText text={warning} />
          </span>
        ))}
        {tried.length > 0 && !isAnswered && <TriedList tried={tried} />}
        {!isSent && onAddMatcher && body && !body.truncated && (
          <LinkButton
            className="text-xs"
            onClick={() => onAddMatcher(body.text)}
          >
            {t("addMatcher")}
          </LinkButton>
        )}
      </div>
    </li>
  );
}

export function SocketTimeline({
  socket,
  onAddMatcher,
}: {
  socket: Socket;
  onAddMatcher?: ((text: string) => void) | undefined;
}) {
  const { t } = useTranslation("log");
  const { messages, count, closed } = socket;
  const missing = count - messages.length;
  return (
    <>
      {missing > 0 && (
        <p className="text-muted text-xs">
          {t("olderMessages", { count: missing })}
        </p>
      )}
      {messages.length === 0 ? (
        <p className="text-soft">{t("noMessages")}</p>
      ) : (
        <ol aria-label={t("tabs.messages")} className="flex flex-col">
          {[...messages.entries()].map(([index, message]) => (
            <MessageRow
              key={missing + index}
              message={message}
              onAddMatcher={onAddMatcher}
            />
          ))}
        </ol>
      )}
      {closed && (
        <p className="text-soft text-xs">
          {t(closed.by === "mock" ? "closedByMock" : "closedByApp", {
            code: closed.code,
            reason: closed.reason,
          })}
        </p>
      )}
    </>
  );
}
