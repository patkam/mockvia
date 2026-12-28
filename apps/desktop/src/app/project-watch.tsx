import type { LogEntry, LogEvent } from "@mockvia/engine";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "./app-state.js";
import { useEngine } from "./engine.js";
import { oneAtATime } from "./one-at-a-time.js";
import { usePlatform } from "./platform.js";

const mostEntries = 1000;

const changedBy = {
  projectChanged: "project.read",
  stateChanged: "state.read",
  recordChanged: "record.read",
  coverageChanged: "coverage.read",
  sessionsChanged: "sessions.read",
  driftChecked: "drift.read",
} as const;

export const logKey = (path: string) => [path, "log.read", { path }];

export function withLogEvent(
  entries: readonly LogEntry[],
  event: LogEvent,
): LogEntry[] {
  if (event.type === "cleared") {
    const { session } = event;
    return session === undefined
      ? []
      : entries.filter((entry) => entry.session !== session);
  }
  const { entry } = event;
  const at = entries.findLastIndex(({ id }) => id === entry.id);
  if (at >= 0) return entries.with(at, entry);
  return event.type === "added"
    ? [...entries, entry].slice(-mostEntries)
    : [...entries];
}

export function ProjectWatch() {
  const { t } = useTranslation("layout");
  const { onEvent } = useEngine();
  const { current } = useAppState();
  const platform = usePlatform();
  const queries = useQueryClient();
  const title = current
    ? t("windowTitle", { project: current.name })
    : "Mockvia";

  const refresh = useMemo(
    () =>
      oneAtATime((key: string) =>
        queries.invalidateQueries({ queryKey: JSON.parse(key) }),
      ),
    [queries],
  );

  useEffect(
    () =>
      onEvent((event) => {
        const { type, path } = event;
        if (type === "log") {
          queries.setQueryData<LogEntry[]>(
            logKey(path),
            (entries) => entries && withLogEvent(entries, event.event),
          );
          if (event.event.type === "added") {
            void refresh(JSON.stringify([path, "coverage.read"]));
          }
          return;
        }
        void refresh(JSON.stringify([path, changedBy[type]]));
        if (type === "projectChanged") {
          void refresh(JSON.stringify([path, "record.read"]));
          void refresh(JSON.stringify([path, "drift.read"]));
          void refresh(JSON.stringify([path, "coverage.read"]));
        }
        if (type === "driftChecked") {
          void refresh(JSON.stringify([path, "drift.failures"]));
        }
        if (type === "sessionsChanged") {
          void refresh(JSON.stringify([path, "state.read"]));
        }
        if (type === "stateChanged") {
          void refresh(JSON.stringify([path, "mock.test"]));
          void refresh(JSON.stringify([path, "state.counts"]));
        }
      }),
    [onEvent, queries, refresh],
  );

  useEffect(() => {
    void platform.setTitle(title);
  }, [platform, title]);

  return null;
}
