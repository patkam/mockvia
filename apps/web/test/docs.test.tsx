// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LanguageContext } from "../src/language.js";
import { readSearch } from "../src/manual.js";
import { Prose } from "../src/prose.js";
import { SearchBox } from "../src/search-box.js";
import { openSite, useSystemTheme } from "./open-site.js";
import { manualPage, overviewPage } from "./pages.js";

beforeEach(() => {
  useSystemTheme(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const serve = (answer: () => Promise<unknown>) => {
  const fetched = vi.fn(async (_: string) => ({ json: answer }));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};

function openSearch() {
  const open = vi.fn();
  render(
    <LanguageContext value="en">
      <SearchBox open={open} />
      <button type="button">Elsewhere</button>
    </LanguageContext>,
  );
  return { open, user: userEvent.setup(), box: screen.getByRole("combobox") };
}

test("the overview lists the pages by section", () => {
  openSite("en", overviewPage("en"));
  screen.getByRole("heading", { level: 1, name: "Mockvia docs" });
  const main = within(screen.getByRole("main"));
  for (const name of ["Start", "Use the app", "Reference"]) {
    main.getByRole("heading", { level: 2, name });
  }
  const quickStart = main.getByRole("link", { name: /^Quick start/ });
  expect(quickStart.getAttribute("href")).toBe("/en/docs/quick-start/");
});

test("a page marks itself in the menu and leads to the ones beside it", () => {
  openSite("en", manualPage("en", "quick-start"));
  const menu = within(screen.getByRole("navigation", { name: "Docs pages" }));
  expect(
    menu
      .getByRole("link", { name: "Quick start: mock a login" })
      .getAttribute("aria-current"),
  ).toBe("page");
  const beside = within(
    screen.getByRole("navigation", { name: "Previous and next page" }),
  ).getAllByRole("link");
  expect(beside.map((link) => link.getAttribute("href"))).toEqual([
    "/en/docs/install/",
    "/en/docs/matchers/",
  ]);
  expect(
    screen
      .getByRole("link", { name: "Edit this page on GitHub" })
      .getAttribute("href"),
  ).toMatch(/\/edit\/main\/docs\/en\/quick-start\.md$/);
});

test("the first and the last page lead to the overview", () => {
  for (const [name, index] of [
    ["install", 0],
    ["reference-control-api", 1],
  ] as const) {
    openSite("th", manualPage("th", name));
    const link = within(
      screen.getByRole("navigation", { name: "หน้าก่อนและหน้าถัดไป" }),
    ).getAllByRole("link")[index];
    expect(link?.getAttribute("href")).toBe("/docs/");
    cleanup();
  }
});

test("on a phone, the page list opens the chosen page", () => {
  const assign = vi.fn();
  vi.stubGlobal("location", { assign });
  openSite("en", manualPage("en", "install"));
  const list = screen.getByRole("combobox", { name: "Docs pages" });
  expect((list as HTMLSelectElement).value).toBe("install");
  fireEvent.change(list, { target: { value: "record" } });
  expect(assign).toHaveBeenCalledWith("/en/docs/record/");
});

test("the copy button copies the code and says so for a moment", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn(async (_: string) => undefined);
  openSite("en", manualPage("en", "install"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const [button] = screen.getAllByRole("button", { name: "Copy" });
  if (!button) throw new Error("no copy button");
  fireEvent.click(screen.getByRole("heading", { level: 1 }));
  fireEvent.click(button);
  fireEvent.click(button);
  await vi.advanceTimersByTimeAsync(0);
  expect(writeText).toHaveBeenCalledWith(
    "npm install --global @mockvia/cli\nmockvia --help",
  );
  expect(button.textContent).toBe("Copied");
  fireEvent.click(button);
  await vi.advanceTimersByTimeAsync(2000);
  expect(button.textContent).toBe("Copy");
  writeText.mockRejectedValue(new Error("blocked"));
  fireEvent.click(button);
  await vi.advanceTimersByTimeAsync(0);
  expect(button.textContent).toBe("Copy");
});

test("in the browser the text comes from the page itself", () => {
  document.body.innerHTML = '<div id="manual"><p>Written before</p></div>';
  render(<Prose id="manual" />);
  expect(screen.getAllByText("Written before")).toHaveLength(2);
  document.body.innerHTML = "";
});

test("searching finds a section, and the keyboard opens it", async () => {
  const fetched = serve(async () => readSearch("en"));
  const { open, user, box } = openSearch();
  await user.type(box, "har file");
  const options = await screen.findAllByRole("option");
  expect(fetched).toHaveBeenCalledExactlyOnceWith("/en/docs/search.json");
  expect(options[0]?.getAttribute("href")).toBe(
    "/en/docs/import/#import-a-har-file",
  );
  await user.keyboard("{ArrowDown}");
  expect(options[1]?.getAttribute("aria-selected")).toBe("true");
  await user.keyboard("{ArrowUp}{Enter}");
  expect(open).toHaveBeenCalledWith("/en/docs/import/#import-a-har-file");
  expect(screen.queryByRole("option")).toBeNull();
});

test("the results close with Escape, by leaving and by choosing one", async () => {
  serve(async () => readSearch("en"));
  const { user, box } = openSearch();
  await user.type(box, "preset");
  await screen.findAllByRole("option");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("option")).toBeNull();
  await user.type(box, "s");
  const [first] = await screen.findAllByRole("option");
  if (first) fireEvent.click(first);
  expect(screen.queryByRole("option")).toBeNull();
  await user.type(box, "{Backspace}");
  await screen.findAllByRole("option");
  await user.click(screen.getByRole("button", { name: "Elsewhere" }));
  expect(screen.queryByRole("option")).toBeNull();
});

test("a search without results, or without its data, says so", async () => {
  serve(async () => []);
  const { user, box } = openSearch();
  await user.type(box, "zzz{Enter}");
  expect((await screen.findByRole("status")).textContent).toMatch(/No page/);
  cleanup();
  serve(async () => {
    throw new Error("offline");
  });
  const again = openSearch();
  await again.user.type(again.box, "mock");
  expect((await screen.findByRole("status")).textContent).toMatch(/not load/);
});
