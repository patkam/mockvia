import type { EngineConnection } from "@mockvia/protocol";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { onAction, sendNotification } from "@tauri-apps/plugin-notification";
import { LazyStore } from "@tauri-apps/plugin-store";
import type { Platform } from "./platform.js";

const stateKey = "state";

export function tauriPlatform(): Platform {
  const store = new LazyStore("mockvia.json");
  return {
    connectEngine: () => invoke<EngineConnection>("engine_connection"),
    loadState: () => store.get(stateKey),
    saveState: async (state) => {
      await store.set(stateKey, state);
      await store.save();
    },
    pickFolder: async (title) =>
      (await open({ directory: true, title })) ?? undefined,
    pickFile: async (title) => (await open({ title })) ?? undefined,
    pickSaveFile: async (name) =>
      (await save({ defaultPath: name })) ?? undefined,
    showInFolder: (path) => invoke("show_project", { path }),
    readToken: (server) => invoke<string | null>("read_token", { server }),
    saveToken: (server, token) => invoke("save_token", { server, token }),
    deleteToken: (server) => invoke("delete_token", { server }),
    setTitle: (title) => getCurrentWindow().setTitle(title),
    setTheme: (theme) =>
      getCurrentWindow().setTheme(theme === "system" ? null : theme),
    notify: ({ title, body, path }) =>
      sendNotification({ title, body, extra: { path } }),
    onNotificationClick: (open) => {
      const listening = onAction(({ notification }) =>
        open(String(notification?.extra.path)),
      );
      return () =>
        void listening.then(
          (listener) => listener.unregister(),
          () => undefined,
        );
    },
  };
}
