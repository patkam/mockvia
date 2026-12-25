// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { App } from "../src/app.js";

test("shows the name of the app", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "Mockvia" })).toBeDefined();
});
