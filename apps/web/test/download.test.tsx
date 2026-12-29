// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { repository } from "../src/addresses.js";
import { languages } from "../src/language.js";
import release from "../src/release.json" with { type: "json" };
import { systemOf } from "../src/system.js";
import { openSite, useSystemTheme } from "./open-site.js";
import { downloadPage } from "./pages.js";

const agents = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
  android: "Mozilla/5.0 (Linux; Android 16; Pixel 10)",
};
const visitFrom = (userAgent: string) =>
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
const cardNames = () =>
  screen.getAllByRole("region").map((card) => card.getAttribute("aria-label"));

beforeEach(() => {
  useSystemTheme(false);
  Object.defineProperty(navigator, "maxTouchPoints", {
    value: 0,
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test.each(languages)("the %s page offers the latest files", (language) => {
  openSite(language, downloadPage(language));
  const links = screen
    .getAllByRole("link")
    .map((link) => link.getAttribute("href") ?? "");
  expect(links.filter((href) => href.includes("/releases/download/"))).toEqual(
    [
      `Mockvia_${release.version}_x64_en-US.msi`,
      `Mockvia_${release.version}_aarch64.dmg`,
      `Mockvia_${release.version}_x64.dmg`,
      "shop-demo.zip",
    ].map(
      (name) => `${repository}/releases/download/v${release.version}/${name}`,
    ),
  );
  screen.getByText(new RegExp(release.version.replaceAll(".", "\\.")));
});

test("each installer shows its own size and checksum", () => {
  openSite("en", downloadPage("en"));
  const checksums = new Set<string>();
  for (const [name, file] of [
    ["Installer (.msi)", release.files.msi],
    ["Apple silicon (.dmg)", release.files.arm],
    ["Intel (.dmg)", release.files.intel],
  ] as const) {
    const box = screen.getByRole("link", { name: `Download ${name}` })
      .parentElement?.parentElement;
    expect(box?.textContent).toContain(`${file.megabytes} MB`);
    expect(box?.textContent).toContain(`SHA-256 ${file.sha256}`);
    expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    checksums.add(file.sha256);
  }
  expect(checksums.size).toBe(3);
});

test("the card for your computer comes first and says so", () => {
  visitFrom(agents.mac);
  openSite("en", downloadPage("en"));
  expect(cardNames()).toEqual(["macOS", "Windows"]);
  within(screen.getByRole("region", { name: "macOS" })).getByText(
    "For your computer",
  );
  expect(screen.getAllByText("For your computer")).toHaveLength(1);
});

test("on a phone no card is marked as yours", () => {
  visitFrom(agents.android);
  openSite("en", downloadPage("en"));
  expect(cardNames()).toEqual(["Windows", "macOS"]);
  expect(screen.queryByText("For your computer")).toBeNull();
});

test("an iPad that calls itself a Mac is not one", () => {
  expect(systemOf({ userAgent: agents.windows, maxTouchPoints: 10 })).toBe(
    "windows",
  );
  expect(systemOf({ userAgent: agents.mac, maxTouchPoints: 0 })).toBe("mac");
  expect(systemOf({ userAgent: agents.mac, maxTouchPoints: 5 })).toBe("other");
});

test("the commands are the ones in the docs", () => {
  openSite("en", downloadPage("en"));
  const commands = [...document.querySelectorAll("pre")].map(
    ({ textContent }) => textContent,
  );
  expect(commands).toEqual([
    "npm install --global @mockvia/cli\nmockvia --help",
    "claude mcp add mockvia -- mockvia mcp /path/to/project",
  ]);
});
