import type { Platform } from "../../src/app/platform.js";
import { startApp } from "../../src/app/start.js";
import "../../src/styles.css";

const params = new URLSearchParams(location.search);
const stateKey = "state";

const platform: Platform = {
  connectEngine: async () => ({
    port: Number(params.get("port")),
    token: params.get("token") ?? "",
  }),
  loadState: async () => JSON.parse(localStorage.getItem(stateKey) ?? "null"),
  saveState: async (state) => {
    localStorage.setItem(stateKey, JSON.stringify(state));
  },
  pickFolder: async () => params.get("folder") ?? undefined,
  pickFile: async () => params.get("file") ?? undefined,
  pickSaveFile: async (name) => `/tmp/${name}`,
  showInFolder: async () => undefined,
  readToken: async (server) => localStorage.getItem(`token ${server}`),
  saveToken: async (server, token) => {
    localStorage.setItem(`token ${server}`, token);
  },
  deleteToken: async (server) => localStorage.removeItem(`token ${server}`),
  setTheme: async () => undefined,
  notify: (notification) => {
    localStorage.setItem("notification", JSON.stringify(notification));
  },
  onNotificationClick: () => () => undefined,
  setTitle: async (title) => {
    document.title = title;
  },
};

void startApp(platform, document.getElementById("root") as HTMLElement);
