import type { MockFile } from "@mockvia/schema";
import { useTranslation } from "react-i18next";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { sideOf, useDrifts, useTimeText } from "./drifts.js";

export function StaleNotice({ mock }: { mock: MockFile }) {
  const { t } = useTranslation(["mocks", "drift"]);
  const { go } = useNavigation();
  const timeText = useTimeText();
  const stale = useDrifts().filter(
    (drift) => drift.mock === mock.id && drift.check.result === "changed",
  );
  if (stale.length === 0) return null;
  return (
    <Notice tone="warning" title={t("stale")}>
      <ul className="text-xs">
        {stale.map(({ response, against, check }) => (
          <li key={`${response} ${against}`}>
            <span className="font-mono">{response}</span>{" "}
            {t("staleAgainst", {
              side: t(`drift:sides.${sideOf(against, mock)}`),
              time: timeText(check.checkedAt),
            })}
          </li>
        ))}
      </ul>
      <Button
        size="small"
        className="self-start"
        onClick={() => go({ name: "drift", mock: mock.id })}
      >
        {t("seeDifference")}
      </Button>
    </Notice>
  );
}
