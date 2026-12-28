import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Language } from "../src/language.js";
import { Site } from "../src/site.js";

export function openSite(language: Language) {
  render(<Site language={language} />);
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
