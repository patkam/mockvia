import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { EditorView } from "@codemirror/view";
import { createHandlers } from "@mockvia/engine-host/handlers";
import { type EngineServer, startServer } from "@mockvia/engine-host/server";
import {
  act,
  cleanup,
  configure,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, vi } from "vitest";
import { WebSocket } from "ws";
import { App } from "../src/app/app.js";
import type { Platform, ProjectNotification } from "../src/app/platform.js";
import { baseName, readSavedState } from "../src/app/saved-state.js";
import { i18next, startI18n } from "../src/i18n/index.js";

configure({
  asyncUtilTimeout: 5000,
  getElementError: (message, container) =>
    new Error(`${message?.split("\n")[0]}\n${container.textContent}`),
});

vi.stubGlobal("WebSocket", WebSocket);
vi.setConfig({ testTimeout: 30_000 });

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const noRects = () => Object.assign([], { item: () => null });
Range.prototype.getClientRects ??= noRects as never;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
document.elementFromPoint ??= () => null;
Element.prototype.scrollIntoView ??= () => {};

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  cleanup();
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

export async function folder(files: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "mockvia-app-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

export const loginYaml = `id: login
method: POST
url: /login
default: failed
responses:
  ok: { label: { th: เข้าได้, en: Signed in }, status: 200, body: { message: "hi {{body.user}}" } }
  failed: { status: 401 }
matchers:
  - id: right
    body: { fields: { user: ann } }
    response: ok
  - id: guest
    query: { guest: "1" }
    response: ok
`;

export const shopFiles = {
  "mockvia.yaml": "name: shop\npresets:\n  down: { login: failed }\n",
  "routes/login.yaml": loginYaml,
  "routes/add.yaml":
    'id: add\nmethod: POST\nurl: /cart/:id\nstate: cart\ndefault: added\nresponses:\n  added: { status: 201, state: { add: "{{body}}" } }\n',
  "state/cart.json": '[{ "id": "a" }]',
};

interface OpenOptions {
  projects?: string[];
  saved?: Record<string, unknown>;
  language?: "th" | "en";
  platform?: Partial<Platform>;
}

export async function openApp(options: OpenOptions = {}) {
  const { projects = [], saved, language = "th", platform } = options;
  const token = "token";
  const servers: EngineServer[] = [];
  const state = {
    projects: projects.map((path) => ({ path, name: baseName(path) })),
    current: projects[0],
    ...saved,
  };
  const calls = {
    saved: undefined as unknown,
    title: "",
    theme: "",
    shown: [] as string[],
    folder: undefined as string | undefined,
    file: undefined as string | undefined,
    saveTo: undefined as string | undefined,
    fileNames: [] as string[],
    tokens: new Map<string, string>(),
    notifications: [] as ProjectNotification[],
    clickNotification: (_path: string) => {},
  };
  cleanups.push(() => Promise.all(servers.map((server) => server.close())));
  await startI18n(language);
  await i18next.changeLanguage(language);
  const app = render(
    <App
      saved={readSavedState(state)}
      platform={{
        connectEngine: async () => {
          const server = await startServer(token, (send) =>
            createHandlers("9.9.9", send),
          );
          servers.push(server);
          return { port: server.port, token };
        },
        loadState: async () => state,
        saveState: async (next) => {
          calls.saved = next;
        },
        pickFolder: async () => calls.folder,
        pickFile: async () => calls.file,
        pickSaveFile: async (name) => {
          calls.fileNames.push(name);
          return calls.saveTo;
        },
        showInFolder: async (path) => {
          calls.shown.push(path);
        },
        readToken: async (server) => calls.tokens.get(server) ?? null,
        saveToken: async (server, token) => {
          calls.tokens.set(server, token);
        },
        deleteToken: async (server) => {
          calls.tokens.delete(server);
        },
        setTheme: async (theme) => {
          calls.theme = theme;
        },
        notify: (notification) => {
          calls.notifications.push(notification);
        },
        onNotificationClick: (open) => {
          calls.clickNotification = open;
          return () => {
            calls.clickNotification = () => {};
          };
        },
        setTitle: async (title) => {
          calls.title = title;
        },
        ...platform,
      }}
    />,
  );
  return { ...app, calls, servers, user: userEvent.setup() };
}

export async function openShop(options: OpenOptions = {}) {
  const path = await folder(shopFiles);
  const app = await openApp({ projects: [path], ...options });
  await screen.findByRole("heading", { name: "Mock server" });
  const read = (file: string) => readFile(join(path, file), "utf8");
  const write = (file: string, text: string) =>
    writeFile(join(path, file), text);
  return { ...app, path, read, write };
}

export async function openMock(
  url: string,
  options: OpenOptions = {},
): ReturnType<typeof openShop> {
  const app = await openShop(options);
  await app.user.click(nav("Mock ทั้งหมด"));
  await app.user.click(await button(url));
  await screen.findByRole("region", { name: "ทดสอบ" });
  return app;
}

export async function button(name: string | RegExp) {
  await screen.findByRole("button", { name });
  return waitFor(() => {
    const found = screen.getByRole<HTMLButtonElement>("button", { name });
    if (found.disabled) throw new Error(`${name} is disabled`);
    return found;
  });
}

export const first = async (role: string, name: string | RegExp) =>
  (await screen.findAllByRole(role, { name }))[0] as HTMLElement;

export const nav = (name: string | RegExp) =>
  within(screen.getByRole("navigation")).getByRole("button", { name });

export const pick = async (user: UserEvent, field: string, option: string) => {
  await user.click(await screen.findByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
};

export const region = (name: string) => screen.findByRole("region", { name });

export const retype = async (
  user: UserEvent,
  field: HTMLElement,
  text: string,
) => {
  await user.clear(field);
  if (text !== "") await user.type(field, text.replace(/[{[]/g, "$&$&"));
};

export async function editorOf(name: string): Promise<EditorView> {
  const field = await screen.findByRole("textbox", { name });
  return EditorView.findFromDOM(field) as EditorView;
}

export async function writeEditor(name: string, text: string) {
  const editor = await editorOf(name);
  act(() =>
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: text },
    }),
  );
}

export const textOf = async (name: string) =>
  (await editorOf(name)).state.doc.toString();
