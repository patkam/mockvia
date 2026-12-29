import { execFileSync, spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright-core";
import { installerOf } from "./installer.mjs";
import {
  closeWindow,
  descendantsOf,
  listProcesses,
  waitFor,
  waitUntilGone,
} from "./processes.mjs";
import { tryMcp } from "./try-mcp.mjs";

const given = resolve(process.argv[2]);
const installer = /\.(msi|dmg)$/.test(given) ? installerOf(given) : undefined;
const command = installer?.app ?? given;
const pathWithoutNode =
  process.platform === "win32"
    ? `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`
    : "/usr/bin:/bin:/usr/sbin:/sbin";
const identifier = "dev.mockvia.desktop";
const appName = /^mockvia-deskto(p|p\.exe)?$/i;
const debugPort = 9333;
const canDrive = process.platform === "win32";
const pictures = resolve("app-pictures");
const picture = (name) => join(pictures, `${name}.png`);

const dataFolder = {
  win32: () => process.env.APPDATA,
  darwin: () => join(homedir(), "Library/Application Support"),
  linux: () => process.env.XDG_DATA_HOME ?? join(homedir(), ".local/share"),
}[process.platform]();

async function prepareProject() {
  const project = join(await mkdtemp(join(tmpdir(), "mockvia-try-")), "shop");
  const example = join(import.meta.dirname, "../../../../examples/shop-demo");
  await cp(example, project, { recursive: true });
  const state = {
    language: "en",
    projects: [{ path: project, name: "shop-demo" }],
    current: project,
  };
  await mkdir(join(dataFolder, identifier), { recursive: true });
  await writeFile(
    join(dataFolder, identifier, "mockvia.json"),
    JSON.stringify({ state }),
  );
}

const envWithoutPath = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^path$/i.test(name)),
);

const appEnv = {
  ...envWithoutPath,
  PATH: installer ? pathWithoutNode : process.env.PATH,
};

async function openApp() {
  spawn(command, [], {
    stdio: "inherit",
    env: {
      ...appEnv,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${debugPort}`,
    },
  });
  const app = await waitFor("the app to open", () =>
    listProcesses().find(({ name }) => appName.test(name)),
  );
  await waitFor("the engine", () =>
    descendantsOf(app.pid).find(({ name }) => name.startsWith("mockvia-node")),
  );
  if (canDrive) return { app, ...(await openPage()) };
  await sleep(3000);
  const [tool, ...args] =
    process.platform === "darwin"
      ? ["screencapture", "-x"]
      : ["import", "-window", "root"];
  execFileSync(tool, [...args, picture("opened")]);
  return { app };
}

async function openPage() {
  const browser = await waitFor("the page", () =>
    chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`).catch(() => null),
  );
  const page = browser.contexts()[0].pages()[0];
  await page.getByText("Engine ready").waitFor();
  return { browser, page };
}

async function answerOneRequest(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Start").click();
  await page
    .getByText(/running at/)
    .first()
    .waitFor();
  const response = await fetch(
    "http://127.0.0.1:4000/users/search?name=xxx&age=18",
    { method: "POST" },
  );
  const { id } = await response.json();
  if (id !== 1) throw new Error(`the mock answered ${id}`);
  const control = await fetch("http://127.0.0.1:4100/__mockvia/log");
  const { entries } = await control.json();
  if (entries[0]?.matcher !== "name-and-age") {
    throw new Error("the control API does not show the request");
  }
  await page.screenshot({ path: picture("project") });
  await button("Request log").click();
  await page.getByText("name-and-age → a").waitFor();
  await page.screenshot({ path: picture("log") });
  await button("Mocks").click();
  await button("/users/search").click();
  await page.getByRole("region", { name: "Result" }).waitFor();
  await page.screenshot({ path: picture("mock") });
  console.log("a request was answered and logged by the app");
}

async function setUpClaude(page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.getByRole("region", {
    name: "Let Claude manage the mocks",
  });
  const setup = await card.locator("pre").innerText();
  const { mockServer } = await tryMcp(setup, appEnv);
  if (mockServer !== "http://127.0.0.1:4000") {
    throw new Error(`Claude's server says: ${mockServer}`);
  }
  await page.screenshot({ path: picture("claude") });
  console.log("the copied setup for Claude works");
}

async function uninstallWhileOpen({ app, browser }) {
  const family = [app, ...descendantsOf(app.pid)];
  await browser?.close();
  await installer.uninstall();
  await waitUntilGone(family);
  console.log("uninstalled while open, nothing left running");
}

async function closeAndCheck({ app, browser }) {
  const family = [app, ...descendantsOf(app.pid)];
  console.log(`running: ${family.map(({ name }) => name).join(", ")}`);
  await browser?.close();
  closeWindow(app.pid);
  await waitUntilGone(family);
  console.log("closed, nothing left running");
}

await mkdir(pictures, { recursive: true });
await prepareProject();
await installer?.install();
const opened = await openApp();
try {
  if (opened.page) {
    await answerOneRequest(opened.page);
    await setUpClaude(opened.page);
  }
} catch (error) {
  await opened.page.screenshot({ path: picture("stopped") });
  console.error(await opened.page.innerText("body"));
  throw error;
}
await closeAndCheck(opened);
if (installer && process.platform === "win32") {
  await uninstallWhileOpen(await openApp());
} else await installer?.uninstall();
process.exit(0);
