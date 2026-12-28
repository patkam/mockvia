import {
  type BrokenProject,
  readServerUrl,
  sendsTokenInClear,
} from "@mockvia/protocol";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input } from "../../components/ui/input.js";

type ConnectServer = (url?: string) => void;

const ConnectServerContext = createContext<ConnectServer | undefined>(
  undefined,
);

export function ConnectServerProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<{ url?: string | undefined }>();
  return (
    <ConnectServerContext value={(url) => setAsked({ url })}>
      {children}
      {asked && (
        <ConnectDialog known={asked.url} onClose={() => setAsked(undefined)} />
      )}
    </ConnectServerContext>
  );
}

export function useConnectServer(): ConnectServer {
  const connect = useContext(ConnectServerContext);
  if (!connect) throw new Error("no connect server provider");
  return connect;
}

type Result =
  { problem: BrokenProject["state"] } | { error: unknown } | "tokenNotKept";

function ResultNotice({ result }: { result: Result }) {
  const { t } = useTranslation(["servers", "projects", "errors"]);
  if (result === "tokenNotKept") {
    return <Notice tone="warning" title={t("tokenNotKept")} />;
  }
  if ("error" in result) {
    return (
      <Notice tone="failed" title={t("errors:title")}>
        <FailureText error={result.error} />
      </Notice>
    );
  }
  return (
    <Notice tone="failed" title={t(`projects:states.${result.problem}`)}>
      <p>{t(`projects:stateHelp.${result.problem}`)}</p>
    </Notice>
  );
}

function ConnectDialog({
  known,
  onClose,
}: {
  known: string | undefined;
  onClose(): void;
}) {
  const { t } = useTranslation(["servers", "common"]);
  const platform = usePlatform();
  const call = useCall();
  const queries = useQueryClient();
  const { openProject } = useAppState();
  const { go } = useNavigation();
  const id = useId();
  const [text, setText] = useState(known ?? "");
  const [token, setToken] = useState("");
  const [tried, setTried] = useState(false);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<Result>();
  const url = readServerUrl(text);
  const isConnected = result === "tokenNotKept";

  const keepToken = async (server: string) => {
    if (token.trim() === "") await platform.deleteToken(server);
    else await platform.saveToken(server, token.trim());
  };

  const open = async (path: string): Promise<Result | undefined> => {
    const opened = await call("remote.open", {
      path,
      token: token.trim() || null,
    });
    if (opened.state !== "ready") {
      await call("project.close", { path });
      return { problem: opened.state };
    }
    const isKept = await keepToken(path).then(
      () => true,
      () => false,
    );
    await queries.invalidateQueries({ queryKey: [path] });
    openProject({ path, name: opened.project.name });
    go({ name: "project" });
    return isKept ? undefined : "tokenNotKept";
  };

  const connect = async () => {
    setTried(true);
    if (url === undefined) return;
    setWorking(true);
    setResult(undefined);
    const next = await open(url).catch((error: unknown) => ({ error }));
    setWorking(false);
    if (next) setResult(next);
    else onClose();
  };

  return (
    <Dialog
      title={t(known === undefined ? "connect" : "changeToken")}
      onClose={onClose}
      footer={
        isConnected ? (
          <Button look="primary" onClick={onClose}>
            {t("common:close")}
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>{t("common:cancel")}</Button>
            <Button
              look="primary"
              disabled={working}
              type="submit"
              form={`${id}-form`}
            >
              {t("connectButton")}
            </Button>
          </>
        )
      }
    >
      {!isConnected && (
        <form
          id={`${id}-form`}
          className="flex flex-col gap-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            void connect();
          }}
        >
          <Field
            label={t("url")}
            htmlFor={`${id}-url`}
            help={t("urlHelp")}
            problem={tried && url === undefined && t("badUrl")}
          >
            <Input
              id={`${id}-url`}
              className="font-mono"
              autoFocus={known === undefined}
              disabled={known !== undefined}
              placeholder={t("urlHint")}
              value={text}
              aria-invalid={tried && url === undefined}
              onChange={({ target }) => setText(target.value)}
            />
          </Field>
          <Field
            label={t("token")}
            htmlFor={`${id}-token`}
            help={t("tokenHelp")}
          >
            <Input
              id={`${id}-token`}
              type="password"
              className="font-mono"
              autoFocus={known !== undefined}
              value={token}
              onChange={({ target }) => setToken(target.value)}
            />
          </Field>
        </form>
      )}
      {!isConnected && url !== undefined && sendsTokenInClear(url) && (
        <Notice tone="warning" title={t("inClear")} />
      )}
      {result && <ResultNotice result={result} />}
    </Dialog>
  );
}
