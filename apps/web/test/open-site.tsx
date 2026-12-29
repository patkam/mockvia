import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Language } from "../src/language.js";
import type { Page } from "../src/page.js";
import { Site } from "../src/site.js";

export function openSite(language: Language, page: Page = { kind: "home" }) {
  render(<Site language={language} page={page} />);
  return userEvent.setup();
}

export async function retype(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  value: string,
) {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  if (value) await user.type(field, value);
}

export function useSystemTheme(isDark: boolean) {
  const listeners = new Set<() => void>();
  const system = {
    matches: isDark,
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  };
  window.matchMedia = () => system as unknown as MediaQueryList;
  return (value: boolean) => {
    system.matches = value;
    for (const listener of listeners) listener();
  };
}
