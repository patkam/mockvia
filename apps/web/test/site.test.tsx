// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { repository } from "../src/addresses.js";
import { messages } from "../src/language.js";
import release from "../src/release.json" with { type: "json" };
import { renderPage } from "../src/render.js";
import { openSite, retype } from "./open-site.js";

const web = resolve(import.meta.dirname, "..");
const root = resolve(web, "../..");
const languages = ["th", "en"] as const;

afterEach(cleanup);

test("typing a login shows the response it gets", async () => {
  const user = openSite("en");
  const answer = () => screen.getByRole("status").textContent;
  expect(answer()).toBe("Hello user");
  await retype(user, "Password", "12345");
  expect(answer()).toBe("Wrong username or password");
  expect(
    screen.getByText("wrong-password").closest("[aria-current]"),
  ).not.toBeNull();
  await retype(user, "Username", "");
  expect(answer()).toBe("Wrong username or password");
  expect(screen.getByText("Default").closest("[aria-current]")).not.toBeNull();
});

test("pressing a response forces it until it is pressed again", async () => {
  const user = openSite("en");
  const button = screen.getByRole("button", { name: /server-down/ });
  await user.click(button);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("status").textContent).toMatch(/went wrong/);
  await user.click(button);
  expect(screen.getByRole("status").textContent).toBe("Hello user");
});

test.each(languages)(
  "every link of the %s page leads somewhere",
  (language) => {
    openSite(language);
    const links = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href") ?? "");
    for (const href of links) {
      if (href.startsWith("#")) {
        expect(document.querySelector(href)).not.toBeNull();
      } else if (href.startsWith("/screens/")) {
        expect(existsSync(join(web, "public", href)), href).toBe(true);
      } else if (href.startsWith(`${repository}/blob/main/`)) {
        const file = href.slice(`${repository}/blob/main/`.length);
        expect(existsSync(join(root, file)), href).toBe(true);
      } else {
        expect(href).toMatch(/^(\/|\/en\/|https:\/\/github\.com\/patkam\/.+)$/);
      }
    }
    expect(
      links.filter((href) => href.includes("/releases/download/")),
    ).toEqual(
      [
        `Mockvia_${release.version}_x64_en-US.msi`,
        `Mockvia_${release.version}_aarch64.dmg`,
        `Mockvia_${release.version}_x64.dmg`,
        "shop-demo.zip",
      ].map(
        (name) => `${repository}/releases/download/v${release.version}/${name}`,
      ),
    );
  },
);

test.each(languages)(
  "the %s page is complete before scripts run",
  async (language) => {
    const file = language === "th" ? "index.html" : "en/index.html";
    const html = await readFile(join(web, file), "utf8");
    const page = renderPage(html, language);
    expect(page).toContain(`<html lang="${language}">`);
    expect(page).toContain(`<title>${messages[language].head.title}</title>`);
    expect(page).toContain(messages[language].download.lead);
    expect(page).not.toContain("canonical");
    const online = renderPage(html, language, "https://example.com");
    expect(online).toContain(
      `rel="canonical" href="https://example.com${language === "th" ? "/" : "/en/"}"`,
    );
    expect(online).toContain(`https://example.com/share-${language}.png`);
    expect(existsSync(join(web, `public/share-${language}.png`))).toBe(true);
  },
);
