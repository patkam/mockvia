import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";

export function RemoveServerButton({
  url,
  name,
  size,
}: {
  url: string;
  name: string;
  size?: "small";
}) {
  const { t } = useTranslation(["servers", "common"]);
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const { removeProject } = useAppState();
  const [asking, setAsking] = useState(false);
  const close = () => setAsking(false);
  const remove = () => {
    close();
    return attempt(async () => {
      await platform.deleteToken(url);
      await call("project.close", { path: url });
      removeProject(url);
    });
  };
  return (
    <>
      <Button
        look="danger"
        {...(size && { size })}
        aria-label={t("removeName", { name })}
        onClick={() => setAsking(true)}
      >
        {t("remove")}
      </Button>
      {asking && (
        <Dialog
          title={t("removeName", { name })}
          onClose={close}
          footer={
            <>
              <Button onClick={close}>{t("common:cancel")}</Button>
              <Button look="danger" onClick={remove}>
                {t("remove")}
              </Button>
            </>
          }
        >
          <p>{t("removeHelp")}</p>
        </Dialog>
      )}
    </>
  );
}
