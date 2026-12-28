// @vitest-environment jsdom
import type { LogEntry } from "@mockvia/engine";
import type { EngineEvent } from "@mockvia/protocol";
import { renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useLog } from "../src/app/log.js";

const engine = vi.hoisted(() => ({
  listeners: new Set<(event: EngineEvent) => void>(),
  answer: (_entries: LogEntry[]) => {},
}));

vi.mock("../src/app/engine.js", () => ({
  useCall: () => () =>
    new Promise<LogEntry[]>((resolve) => {
      engine.answer = resolve;
    }),
  useEngine: () => ({
    onEvent: (listener: (event: EngineEvent) => void) => {
      engine.listeners.add(listener);
      return () => engine.listeners.delete(listener);
    },
  }),
  useProjectQuery: (
    _method: string,
    _params: unknown,
    options: { queryFn: () => Promise<LogEntry[]> },
  ) => options,
}));

const entry = (id: number, status: number) => ({ id, status }) as LogEntry;

test("what happens while the log is read is not lost", async () => {
  const { result } = renderHook(() => useLog("/shop"));
  const { queryFn } = result.current as unknown as {
    queryFn: () => Promise<LogEntry[]>;
  };
  const reading = queryFn();
  const tell = (path: string, id: number, type: "added" | "updated") => {
    for (const listener of engine.listeners) {
      listener({ type: "log", path, event: { type, entry: entry(id, 500) } });
    }
  };
  tell("/shop", 1, "updated");
  engine.answer([entry(1, 200)]);
  tell("/shop", 2, "added");
  tell("/other", 3, "added");
  expect(await reading).toEqual([entry(1, 500), entry(2, 500)]);
  expect(engine.listeners.size).toBe(0);
});
