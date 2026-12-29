import { isRemote } from "@mockvia/protocol";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "./app-state.js";
import { useEngine, useProjectQuery } from "./engine.js";
import { useNavigation } from "./navigation.js";
import { usePlatform } from "./platform.js";
import { autoCheckOf, type SavedProject } from "./saved-state.js";

function ProjectDriftWatch({ project }: { project: SavedProject }) {
  const { t } = useTranslation("drift");
  const { path, name } = project;
  const { status, onEvent } = useEngine();
  const platform = usePlatform();
  const { data } = useProjectQuery("project.read", { path });
  const client = status.phase === "ready" ? status.client : undefined;
  const isReady = data?.state === "ready";
  const { isOn, everyHours, live } = autoCheckOf(project);

  useEffect(() => {
    if (!client || !isReady) return;
    const settings = isOn ? { everyHours, live } : null;
    client.call("drift.schedule", { path, settings }).catch(() => undefined);
  }, [client, isReady, path, isOn, everyHours, live]);

  useEffect(() => {
    if (!client) return;
    return () => {
      client
        .call("drift.schedule", { path, settings: null })
        .catch(() => undefined);
    };
  }, [client, path]);

  useEffect(
    () =>
      onEvent((event) => {
        if (event.type !== "driftChecked" || event.path !== path) return;
        if (!event.news) return;
        const { outdated } = event.news;
        platform.notify({
          title:
            outdated > 0 ? t("news", { count: outdated }) : t("noneOutdated"),
          body: t("newsBody", { project: name }),
          path,
        });
      }),
    [onEvent, platform, path, name, t],
  );

  return null;
}

export function DriftWatch() {
  const { saved, current, openProject } = useAppState();
  const { go } = useNavigation();
  const platform = usePlatform();

  useEffect(
    () =>
      platform.onNotificationClick((path) => {
        const project = saved.projects.find((item) => item.path === path);
        if (!project) return;
        openProject(project);
        go({ name: "drift" });
      }),
    [platform, saved, openProject, go],
  );

  return current && !isRemote(current.path) ? (
    <ProjectDriftWatch key={current.path} project={current} />
  ) : null;
}
