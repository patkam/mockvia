import type { LogEntry, LogEvent } from "@mockvia/engine";
import { isOpenSocket } from "../model/sockets.js";
import { useCall, useEngine, useProjectQuery } from "./engine.js";

const mostEntries = 1000;

function withoutOldest(entries: readonly LogEntry[]): LogEntry[] {
  if (entries.length <= mostEntries) return [...entries];
  const oldest = entries.findIndex((entry) => !isOpenSocket(entry));
  return entries.toSpliced(Math.max(oldest, 0), 1);
}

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
    ? withoutOldest([...entries, entry])
    : [...entries];
}

export function useLog(path: string) {
  const call = useCall();
  const { onEvent } = useEngine();
  const queryFn = async () => {
    const missed: LogEvent[] = [];
    const stop = onEvent((event) => {
      if (event.type === "log" && event.path === path) missed.push(event.event);
    });
    try {
      return missed.reduce(withLogEvent, await call("log.read", { path }));
    } finally {
      stop();
    }
  };
  return useProjectQuery("log.read", { path }, { queryFn });
}
