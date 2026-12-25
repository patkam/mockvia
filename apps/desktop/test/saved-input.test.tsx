// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { SavedInput } from "../src/components/ui/input.js";

afterEach(cleanup);

function open() {
  const saves: { text: string; finish(saved: boolean): void }[] = [];
  const field = (value: string) => (
    <SavedInput
      value={value}
      onSave={(text) =>
        new Promise<boolean>((finish) => saves.push({ text, finish }))
      }
    />
  );
  const { rerender } = render(field("a"));
  const input = screen.getByRole<HTMLInputElement>("textbox");
  return {
    user: userEvent.setup(),
    input,
    saves,
    texts: () => saves.map(({ text }) => text),
    arrive: (value: string) => rerender(field(value)),
    finish: async (index: number, saved = true) => {
      saves[index]?.finish(saved);
      await new Promise((resolve) => setTimeout(resolve));
    },
  };
}

test("a saved value stays and can be undone before the project arrives", async () => {
  const { user, input, texts, arrive, finish } = open();
  await user.type(input, "b{Enter}");
  await finish(0);
  expect(input.value).toBe("ab");
  await user.type(input, "{Backspace}{Enter}");
  expect(texts()).toEqual(["ab", "a"]);
  await finish(1);
  arrive("ab");
  arrive("a");
  expect(input.value).toBe("a");
});

test("typing during a save is kept and going back is saved too", async () => {
  const { user, input, texts, finish } = open();
  await user.type(input, "b{Enter}{Enter}");
  await user.type(input, "{Backspace}");
  await finish(0);
  expect(input.value).toBe("a");
  await user.keyboard("{Enter}");
  expect(texts()).toEqual(["ab", "a"]);
});

test("a refused save shows the old value, and a newer value wins", async () => {
  const { user, input, arrive, finish } = open();
  await user.type(input, "b{Enter}");
  await finish(0, false);
  expect(input.value).toBe("a");
  await user.type(input, "c{Enter}");
  await finish(1);
  arrive("d");
  arrive("a");
  expect(input.value).toBe("a");
});
