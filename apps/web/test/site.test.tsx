// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { repository } from "../src/addresses.js";
import { languages } from "../src/language.js";
import release from "../src/release.json" with { type: "json" };
import { openSite, retype, useSystemTheme } from "./open-site.js";

beforeEach(() => {
  useSystemTheme(false);
});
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

test.each(languages)("the %s page offers the latest installers", (language) => {
  openSite(language);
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
});
