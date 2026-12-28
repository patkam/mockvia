import { driftScheduleSchema, mostDriftHours } from "@mockvia/protocol";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import {
  type AutoCheck,
  autoCheckOf,
  type SavedProject,
  withAutoCheck,
} from "../../app/saved-state.js";
import { Card } from "../../components/ui/card.js";
import { SavedInput } from "../../components/ui/input.js";
import { Tick } from "../../components/ui/tick.js";

export function AutoCheckCard({ project }: { project: SavedProject }) {
  const { t } = useTranslation("drift");
  const { update } = useAppState();
  const settings = autoCheckOf(project);
  const change = (changes: Partial<AutoCheck>) =>
    update((state) => withAutoCheck(state, project.path, changes));
  return (
    <Card aria-label={t("auto")} className="flex flex-col gap-2 p-3">
      <Tick
        label={t("auto")}
        checked={settings.isOn}
        onChange={(isOn) => change({ isOn })}
      />
      {settings.isOn && (
        <div className="flex flex-col gap-2 pl-5">
          <div className="flex items-start gap-2">
            <span className="pt-1">{t("everyHours")}</span>
            <div className="flex w-[180px]">
              <SavedInput
                aria-label={t("everyHours")}
                inputMode="numeric"
                value={String(settings.everyHours)}
                check={(text) =>
                  driftScheduleSchema.shape.everyHours.safeParse(Number(text))
                    .success
                    ? undefined
                    : t("hoursProblem", { most: mostDriftHours })
                }
                onSave={async (text) => {
                  change({ everyHours: Number(text) });
                  return true;
                }}
              />
            </div>
          </div>
          <div>
            <Tick
              label={t("autoLive")}
              checked={settings.live}
              onChange={(live) => change({ live })}
            />
            <p className="pl-5 text-muted text-xs">{t("autoLiveHelp")}</p>
          </div>
        </div>
      )}
      <p className="text-muted text-xs">{t("autoHelp")}</p>
    </Card>
  );
}
