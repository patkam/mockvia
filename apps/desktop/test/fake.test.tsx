// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { templateSource } from "../src/components/ui/json-editor.js";
import { suggestionsWith } from "../src/model/suggestions.js";
import {
  button,
  editorOf,
  nav,
  openMock,
  openShop,
  pick,
  region,
  retype,
  writeEditor,
} from "./open-app.js";

test("suggests fake values with an example in the chosen language", async () => {
  const thai = suggestionsWith(["body"], "th");
  expect(thai[0]).toEqual({ label: "body" });
  expect(thai).toContainEqual({ label: "fake.number 1 100", detail: "42" });
  const nameIn = (list: typeof thai) =>
    list.find(({ label }) => label === "fake.name")?.detail;
  expect(nameIn(thai)).toMatch(/[ก-๙]/);
  expect(nameIn(suggestionsWith([], "en"))).toMatch(/^[\w ]+$/);
  expect(templateSource(() => thai)).toBeTypeOf("function");
});

test("a response has its own language and shows made values", async () => {
  const { user, read } = await openMock("/cart/:id");
  const part = within(await region("Response"));
  await user.click(part.getByRole("tab", { name: /ตั้งค่า/ }));
  await pick(user, "ภาษาของข้อมูลปลอม", "English");
  await pick(user, "ทำกับ store cart", "ไม่ทำอะไร");
  await user.click(part.getByRole("tab", { name: "Body" }));
  await user.click(part.getByRole("button", { name: "JSON" }));
  await writeEditor(
    "Body ของ response",
    '{ "$repeat": 2, "item": { "name": "{{fake.name}}" } }',
  );
  await waitFor(async () => {
    const shown = (await editorOf("Body ที่ตอบ")).state.doc.toString();
    expect(JSON.parse(shown)).toEqual([
      { name: expect.stringMatching(/^[\x20-\x7e]+$/) },
      { name: expect.stringMatching(/^[\x20-\x7e]+$/) },
    ]);
  });
  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/add.yaml");
    expect(file).toContain("schemaVersion: 2");
    expect(file).toMatch(/fake: \{ locale: en \}/);
    expect(file).toContain("$repeat: 2");
  });
});

test("the project settings keep the language and the seed", async () => {
  const { user, read } = await openShop();
  await user.click(nav("ตั้งค่า"));
  const seed = await screen.findByRole("textbox", {
    name: "Seed ของข้อมูลปลอม",
  });
  await retype(user, seed, "abc");
  await screen.findByText("seed ต้องเป็นจำนวนเต็ม");
  await retype(user, seed, "42");
  await user.tab();
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toMatch(/fake:\s+seed: 42/),
  );
  const language = screen.getByRole("group", {
    name: "ภาษาของข้อมูลปลอม",
  });
  await user.click(within(language).getByRole("button", { name: "English" }));
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toContain("locale: en"),
  );
  await retype(user, seed, "");
  await user.tab();
  await waitFor(async () => {
    const file = await read("mockvia.yaml");
    expect(file).toContain("locale: en");
    expect(file).not.toContain("seed");
  });
});
