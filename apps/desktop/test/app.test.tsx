// @vitest-environment jsdom

import type { LogEntry } from "@mockvia/engine";
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { oneAtATime } from "../src/app/one-at-a-time.js";
import type { Platform } from "../src/app/platform.js";
import { withLogEvent } from "../src/app/project-watch.js";
import {
  baseName,
  parentOf,
  readSavedState,
  withName,
  withoutProject,
  withProject,
} from "../src/app/saved-state.js";
import { startApp } from "../src/app/start.js";
import { tauriPlatform } from "../src/app/tauri-platform.js";
import { languageOf } from "../src/i18n/index.js";
import { button, nav, openApp, openShop, retype } from "./open-app.js";

const root = document.documentElement;

afterEach(clearMocks);

test("the app shell does everything outside the page", async () => {
  const asked: [string, unknown][] = [];
  const answers: Record<string, unknown> = {
    engine_connection: { port: 1, token: "t" },
    "plugin:store|load": 7,
    "plugin:store|get": [{ projects: [] }, true],
    "plugin:dialog|open": null,
    "plugin:dialog|save": "/a.har",
    read_token: "secret",
  };
  mockWindows("main");
  mockIPC((command, args) => {
    asked.push([command, args]);
    return answers[command];
  });
  const platform = tauriPlatform();
  expect(await platform.connectEngine()).toEqual({ port: 1, token: "t" });
  expect(await platform.loadState()).toEqual({ projects: [] });
  await platform.saveState({ projects: [1] });
  expect(await platform.pickFolder("Folder")).toBeUndefined();
  expect(await platform.pickSaveFile("a.har")).toBe("/a.har");
  await platform.showInFolder("/a");
  await platform.setTitle("Mockvia");
  await platform.setTheme("dark");
  await platform.setTheme("system");
  const server = "http://a.test";
  expect(await platform.readToken(server)).toBe("secret");
  await platform.saveToken(server, "new");
  await platform.deleteToken(server);
  expect(asked).toContainEqual(["save_token", { server, token: "new" }]);
  expect(asked).toContainEqual(["delete_token", { server }]);
  const commands = asked.map(([command]) => command);
  expect(commands).toContain("plugin:store|save");
  expect(commands).toContain("plugin:window|set_title");
  expect(asked).toContainEqual(["show_project", { path: "/a" }]);
  const themes = asked
    .filter(([command]) => command === "plugin:window|set_theme")
    .map(([, args]) => (args as { value: unknown }).value);
  expect(themes).toEqual(["dark", null]);
});

test("the app starts even when nothing saved can be read", async () => {
  const place = document.body.appendChild(document.createElement("div"));
  const platform = {
    loadState: () => Promise.reject(new Error("broken")),
    connectEngine: () => new Promise(() => {}),
    setTitle: async () => {},
    setTheme: () => Promise.reject(new Error("refused")),
    onNotificationClick: () => () => {},
  } as Partial<Platform> as Platform;
  await act(() => startApp(platform, place));
  expect(screen.getByRole("heading").textContent).toBe("Start with a project");
  expect(root.dataset.theme).toBe("system");
  place.remove();
});

test("the language of the computer is used when there is a translation", () => {
  expect(languageOf(["fr", "th-TH", "en"])).toBe("th");
  expect(languageOf(["en-GB"])).toBe("en");
  expect(languageOf([])).toBe("en");
});

test("opened projects are remembered, newest first", () => {
  expect(readSavedState({ projects: "?" }).projects).toEqual([]);
  const start = readSavedState({
    projects: [{ path: "/a", name: "A" }],
    current: "/a",
  });
  const two = withProject(start, { path: "/b", name: "B" });
  expect(two.projects.map(({ name }) => name)).toEqual(["B", "A"]);
  expect(withName(two, { path: "/a", name: "A" })).toBe(two);
  expect(withName(two, { path: "/a", name: "Z" }).projects[1]?.name).toBe("Z");
  expect(withoutProject(two, "/a")).toMatchObject({ current: "/b" });
  expect(withoutProject(two, "/b").current).toBeUndefined();
  expect(baseName("C:\\QA\\shop\\")).toBe("shop");
  expect(baseName("/")).toBe("/");
  expect(parentOf("C:\\QA\\shop\\")).toBe("C:\\QA\\");
});

test("log events change the list that is already loaded", () => {
  const entry = (id: number, status = 200) => ({ id, status }) as LogEntry;
  const added = withLogEvent([entry(1)], { type: "added", entry: entry(2) });
  expect(added.map(({ id }) => id)).toEqual([1, 2]);
  const updated = { type: "updated", entry: entry(1, 500) } as const;
  expect(withLogEvent(added, updated)[0]?.status).toBe(500);
  const gone = { type: "updated", entry: entry(9) } as const;
  expect(withLogEvent(added, gone)).toEqual(added);
  expect(withLogEvent(added, { type: "cleared" })).toEqual([]);
  const own = { ...entry(3), session: "a" };
  expect(
    withLogEvent([...added, own], { type: "cleared", session: "a" }),
  ).toEqual(added);
});

test("repeated refreshes of one thing wait for each other", async () => {
  const done: (() => void)[] = [];
  const refresh = oneAtATime(
    (_key: string) => new Promise<void>((resolve) => done.push(resolve)),
  );
  void refresh("a");
  void refresh("a");
  void refresh("a");
  void refresh("b");
  expect(done).toHaveLength(2);
  done[0]?.();
  await waitFor(() => expect(done).toHaveLength(3));
});

test("theme and language change at once and are remembered", async () => {
  const { user, calls } = await openApp();
  await user.click(nav("เปลี่ยนเป็นโหมดมืด"));
  expect(root.dataset.theme).toBe("dark");
  await user.click(nav("เปลี่ยนเป็นโหมดสว่าง"));
  expect(calls.theme).toBe("light");
  await user.click(nav("ตั้งค่า"));
  const themes = screen.getByRole("group", { name: "ธีม" });
  await user.click(within(themes).getByRole("button", { name: "ตามเครื่อง" }));
  expect(root.dataset.theme).toBe("system");
  const languages = screen.getByRole("group", { name: "ภาษา" });
  await user.click(within(languages).getByRole("button", { name: "English" }));
  expect(root.lang).toBe("en");
  expect(calls.saved).toMatchObject({ language: "en", theme: "system" });
  await user.click(
    within(screen.getByRole("contentinfo")).getByRole("button", {
      name: "ไทย",
    }),
  );
  expect(root.lang).toBe("th");
});

test("CORS and the match header can be turned off", async () => {
  const { user, read } = await openShop();
  await user.click(nav("ตั้งค่า"));
  await user.click(
    await screen.findByRole("checkbox", { name: "ใส่ header CORS ให้เอง" }),
  );
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toContain("cors: false"),
  );
});

test("CORS can be limited to some sites", async () => {
  const { user, read } = await openShop();
  await user.click(nav("ตั้งค่า"));
  const origins = await screen.findByRole("textbox", {
    name: "เว็บที่เรียกได้",
  });
  await user.type(origins, "example.com{Enter}");
  await screen.findByText(/ต้องเป็น origin/);
  await retype(user, origins, "https://a.test, http://localhost:3000");
  await user.tab();
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toMatch(
      /cors:\s+(\[ ?|- )"?https:\/\/a\.test/,
    ),
  );
  await retype(user, origins, "");
  await user.tab();
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toContain("cors: true"),
  );
});

test("a failed engine can be started again", async () => {
  let tries = 0;
  const { user } = await openApp({
    platform: {
      connectEngine: async () => {
        tries += 1;
        throw new Error("no engine");
      },
    },
  });
  await screen.findByRole("heading", { name: "เปิด engine ไม่ได้" });
  await user.click(await button("ลองใหม่"));
  await waitFor(() => expect(tries).toBe(2));
});

test("an engine that stops right away is not restarted forever", async () => {
  const { servers } = await openShop();
  await screen.findByText("engine 9.9.9");
  await act(async () => {
    await servers[0]?.close();
  });
  await screen.findByRole("heading", { name: "เปิด engine ไม่ได้" });
  expect(servers).toHaveLength(1);
});
