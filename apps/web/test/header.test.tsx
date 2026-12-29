// @vitest-environment jsdom
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Page } from "../src/page.js";
import { themeKey, themeScript } from "../src/theme.js";
import { openSite, useSystemTheme } from "./open-site.js";
import {
  changelogPage,
  downloadPage,
  manualPage,
  overviewPage,
} from "./pages.js";

let setSystemDark: (value: boolean) => void;

beforeEach(() => {
  setSystemDark = useSystemTheme(false);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
});

const menuLinks = (name: string) =>
  within(screen.getByRole("navigation", { name })).getAllByRole("link");

test.each([
  ["th", "เมนูหลัก", ["หน้าแรก", "คู่มือ", "ดาวน์โหลด", "Changelog"], ""],
  ["en", "Main menu", ["Home", "Docs", "Download", "Changelog"], "/en"],
] as const)(
  "the %s menu has the same entries on every page",
  (language, name, labels, start) => {
    const pages: [Page, string][] = [
      [{ kind: "home" }, labels[0]],
      [overviewPage(language), labels[1]],
      [manualPage(language, "install"), labels[1]],
      [downloadPage(language), labels[2]],
      [changelogPage(language), labels[3]],
    ];
    for (const [page, current] of pages) {
      openSite(language, page);
      const links = menuLinks(name);
      expect(links.map((link) => link.textContent)).toEqual(labels);
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        `${start}/`,
        `${start}/docs/`,
        `${start}/download/`,
        `${start}/changelog/`,
      ]);
      expect(
        links
          .filter((link) => link.getAttribute("aria-current") === "page")
          .map((link) => link.textContent),
      ).toEqual([current]);
      cleanup();
    }
  },
);

test("the language switch keeps the page", () => {
  openSite("th", manualPage("th", "matchers"));
  const [thai, english] = menuLinks("ภาษา");
  expect(thai?.getAttribute("aria-current")).toBe("true");
  expect(thai?.getAttribute("href")).toBe("/docs/matchers/");
  expect(english?.getAttribute("aria-current")).toBeNull();
  expect(english?.getAttribute("href")).toBe("/en/docs/matchers/");
});

test("the menu button opens the menu, and choosing an entry closes it", async () => {
  const user = openSite("en");
  const button = screen.getByRole("button", { name: "Menu" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await user.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  await user.click(screen.getByRole("link", { name: "Download" }));
  expect(button.getAttribute("aria-expanded")).toBe("false");
});

test("the theme button changes the colours, remembers it and goes back to the system", async () => {
  const user = openSite("en");
  const { dataset } = document.documentElement;
  await user.click(screen.getByRole("button", { name: "Switch to dark mode" }));
  expect(dataset.theme).toBe("dark");
  expect(localStorage.getItem(themeKey)).toBe("dark");
  await user.click(
    screen.getByRole("button", { name: "Switch to light mode" }),
  );
  expect(dataset.theme).toBeUndefined();
  expect(localStorage.getItem(themeKey)).toBeNull();
  act(() => setSystemDark(true));
  await user.click(
    screen.getByRole("button", { name: "Switch to light mode" }),
  );
  expect(dataset.theme).toBe("light");
});

test("a page opens in the remembered theme", () => {
  localStorage.setItem(themeKey, "dark");
  new Function(themeScript)();
  expect(document.documentElement.dataset.theme).toBe("dark");
  openSite("en");
  screen.getByRole("button", { name: "Switch to light mode" });
});

test("the theme button works when the browser blocks storage", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const user = openSite("th");
  await user.click(screen.getByRole("button", { name: "เปลี่ยนเป็นโหมดมืด" }));
  expect(document.documentElement.dataset.theme).toBe("dark");
});
