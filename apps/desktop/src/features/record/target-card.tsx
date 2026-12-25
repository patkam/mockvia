import { translate } from "@mockvia/messages";
import { headerNameSchema, headerText, proxySchema } from "@mockvia/schema";
import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useProject } from "../../app/project.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Field } from "../../components/ui/field.js";
import { Input, SavedInput } from "../../components/ui/input.js";

const pathsIn = (text: string) =>
  text
    .split(",")
    .map((path) => path.trim())
    .filter(Boolean);

function AddHeaderDialog({ onClose }: { onClose(): void }) {
  const { t } = useTranslation(["record", "common"]);
  const { path } = useProject();
  const call = useCall();
  const attempt = useAttempt();
  const id = useId();
  const [name, setName] = useState("Authorization");
  const [value, setValue] = useState("");
  const [tried, setTried] = useState(false);
  const problems = {
    name: headerNameSchema.safeParse(name.trim()).success
      ? undefined
      : t("badHeaderName"),
    value:
      value.trim() === ""
        ? t("common:required")
        : headerText.test(value.trim())
          ? undefined
          : t("badHeaderValue"),
  };
  const shown = tried ? problems : undefined;
  const save = async () => {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    const saved = await attempt(() =>
      call("proxy.saveHeader", {
        path,
        name: name.trim(),
        value: value.trim(),
      }),
    );
    if (saved) onClose();
  };
  return (
    <Dialog
      title={t("addHeader")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" type="submit" form={`${id}-form`}>
            {t("common:save")}
          </Button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field
          label={t("headerName")}
          htmlFor={`${id}-name`}
          problem={shown?.name}
        >
          <Input
            id={`${id}-name`}
            className="font-mono"
            value={name}
            aria-invalid={shown?.name !== undefined}
            onChange={({ target }) => setName(target.value)}
          />
        </Field>
        <Field
          label={t("headerValue")}
          htmlFor={`${id}-value`}
          help={t("headerValueHelp")}
          problem={shown?.value}
        >
          <Input
            id={`${id}-value`}
            type="password"
            autoFocus
            className="font-mono"
            value={value}
            aria-invalid={shown?.value !== undefined}
            onChange={({ target }) => setValue(target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}

export function TargetCard({
  missingVariables,
}: {
  missingVariables: readonly string[];
}) {
  const { t } = useTranslation(["record", "common"]);
  const { path, project } = useProject();
  const { proxy } = project;
  const language = useLanguage();
  const call = useCall();
  const attempt = useAttempt();
  const [adding, setAdding] = useState(false);
  const { target, record } = proxySchema.shape;
  const problemOf = (
    result: ReturnType<typeof target.safeParse | typeof record.safeParse>,
  ) => {
    const message = result.error?.issues[0]?.message;
    return message && translate(message, language);
  };
  const headers = Object.keys(proxy?.headers ?? {});
  return (
    <Card aria-label={t("target")} className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold text-[15px]">{t("target")}</h2>
      <Field label={t("targetUrl")} help={t("targetHelp")}>
        <div className="flex w-full max-w-[560px] items-start gap-1.5">
          <SavedInput
            aria-label={t("targetUrl")}
            className="font-mono"
            placeholder="https://api.example.com"
            value={proxy?.target ?? ""}
            check={(text) =>
              text === "" && !proxy
                ? undefined
                : problemOf(target.safeParse(text))
            }
            onSave={(text) =>
              attempt(() =>
                call("proxy.save", { path, changes: { target: text } }),
              )
            }
          />
          {proxy && (
            <Button
              onClick={() => attempt(() => call("proxy.remove", { path }))}
            >
              {t("stopForwarding")}
            </Button>
          )}
        </div>
      </Field>
      {proxy && (
        <>
          <Field label={t("headers")} help={t("headersHelp")}>
            <ul className="flex flex-col gap-1">
              {headers.map((name) => (
                <li key={name} className="flex items-center gap-2">
                  <code className="font-mono text-xs">{name}</code>
                  <span className="text-muted text-xs">{t("hiddenValue")}</span>
                  <Button
                    size="small"
                    look="danger"
                    aria-label={t("removeHeader", { name })}
                    onClick={() =>
                      attempt(() => call("proxy.removeHeader", { path, name }))
                    }
                  >
                    <Trash2 size={13} aria-hidden />
                  </Button>
                </li>
              ))}
              <li>
                <Button size="small" onClick={() => setAdding(true)}>
                  <Plus size={13} aria-hidden />
                  {t("addHeader")}
                </Button>
              </li>
            </ul>
          </Field>
          <Field label={t("paths")} help={t("pathsHelp")}>
            <SavedInput
              aria-label={t("paths")}
              className="max-w-[320px] font-mono"
              placeholder="/api/*"
              value={(proxy.record ?? []).join(", ")}
              check={(text) =>
                pathsIn(text).length === 0
                  ? undefined
                  : problemOf(record.safeParse(pathsIn(text)))
              }
              onSave={(text) =>
                attempt(() =>
                  call("proxy.save", {
                    path,
                    changes: { record: pathsIn(text) },
                  }),
                )
              }
            />
          </Field>
        </>
      )}
      {missingVariables.length > 0 && (
        <Notice
          tone="warning"
          title={t("missing", { names: missingVariables.join(", ") })}
        >
          {t("missingHelp")}
        </Notice>
      )}
      {adding && <AddHeaderDialog onClose={() => setAdding(false)} />}
    </Card>
  );
}
