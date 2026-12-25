import { translate } from "@mockvia/messages";
import { HostError } from "@mockvia/protocol";
import type { Diagnostic } from "@mockvia/schema";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/button.js";
import { Dialog } from "../components/ui/dialog.js";
import { useLanguage } from "./language.js";

export function EngineText({ text }: { text: string }) {
  return translate(text, useLanguage());
}

export function ProblemList({ problems }: { problems: readonly Diagnostic[] }) {
  const { t } = useTranslation();
  return (
    <ul className="flex min-w-0 select-text flex-col gap-1.5">
      {problems.map(({ message, file, line }) => (
        <li
          key={`${file}:${line}:${message}`}
          className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          <EngineText text={message} />
          <span className="block font-mono text-muted text-xs">
            {file}
            {line !== undefined && ` · ${t("line", { line })}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function FailureText({ error }: { error: unknown }) {
  const { t } = useTranslation("errors");
  if (error instanceof HostError) {
    if (error.reason === "disconnected") return t("disconnected");
    if (error.reason === "fileChanged") return t("fileChanged");
    if (error.reason === "refused") return <EngineText text={error.message} />;
    if (error.problems.length > 0) {
      return <ProblemList problems={error.problems} />;
    }
  }
  const detail = error instanceof Error ? error.message : String(error);
  return t("internal", { detail });
}

type Attempt = (action: () => Promise<unknown>) => Promise<boolean>;

const AttemptContext = createContext<Attempt | undefined>(undefined);

export function FailureProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["errors", "common"]);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const attempt = useCallback<Attempt>(async (action) => {
    try {
      await action();
      return true;
    } catch (error) {
      setFailure({ error });
      return false;
    }
  }, []);
  const close = () => setFailure(undefined);
  return (
    <AttemptContext value={attempt}>
      {children}
      {failure && (
        <Dialog
          title={t("title")}
          onClose={close}
          footer={
            <Button look="primary" onClick={close}>
              {t("common:close")}
            </Button>
          }
        >
          <FailureText error={failure.error} />
        </Dialog>
      )}
    </AttemptContext>
  );
}

export function useAttempt(): Attempt {
  const attempt = useContext(AttemptContext);
  if (!attempt) throw new Error("no failure provider");
  return attempt;
}
