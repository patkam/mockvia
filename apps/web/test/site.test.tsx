// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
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

test("the home page leads to the download page", () => {
  openSite("en");
  for (const name of ["Download Mockvia", "Choose a download"]) {
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
      "/en/download/",
    );
  }
});
