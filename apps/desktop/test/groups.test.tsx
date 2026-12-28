// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { startI18n } from "../src/i18n/index.js";
import { button, openMock, pick, region, retype } from "./open-app.js";

beforeEach(() => startI18n("th"));

const row = (name: string) => within(screen.getByRole("group", { name }));

test("name = xxx and (type = vip or gold) is made with the keyboard alone", async () => {
  const { user, read } = await openMock("/login");
  const part = within(await region("Matcher"));
  part.getByRole("tab", { name: "Params" }).focus();
  await user.keyboard("{Enter}");
  const key = await part.findByRole("textbox", { name: "Key แถว 1" });
  key.focus();
  await user.keyboard("name{Tab}xxx");
  (await button("เพิ่มกลุ่ม")).focus();
  await user.keyboard("{Enter}type");
  expect(document.activeElement).toBe(
    row("1.1").getByRole("textbox", { name: "Key" }),
  );
  await user.tab({ shift: true });
  await user.keyboard("{ArrowDown}");
  await user.click(await screen.findByRole("option", { name: "Body" }));
  await user.type(row("1.1").getByRole("textbox", { name: "ค่า" }), "vip");
  (await button("เพิ่มเงื่อนไข")).focus();
  await user.keyboard("{Enter}type{Tab}{Tab}gold");
  const sentence = /name = xxx และ user = ann และ \(type = vip หรือ gold\)/;
  expect((await screen.findAllByText(sentence)).length).toBeGreaterThan(1);

  await user.click(await button("เติมให้"));
  const result = within(await region("ผล"));
  await result.findByText(/right ตรง ตอบ ok/);
  await result.findByText("ตรงข้อใดข้อหนึ่ง");
  const body = screen.getByRole("textbox", { name: "Body ของ request" });
  await retype(user, body, '{"user":"ann","type":"normal"}');
  await result.findByText(/ต้องเป็น "gold" แต่ได้ "normal"/);

  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/login.yaml");
    expect(file).toContain("schemaVersion: 2");
    expect(file).toMatch(
      /any:\s+- body: type\s+is: vip\s+- body: type\s+is: gold/,
    );
  });
});

test("groups hold inner groups, other kinds of rows, and can be removed", async () => {
  const { user } = await openMock("/login");
  await user.click(await button("เพิ่มกลุ่ม"));
  await user.click(await button("เพิ่มกลุ่มย่อย"));
  expect(screen.getAllByRole("button", { name: "เพิ่มกลุ่มย่อย" })).toHaveLength(1);
  const inner = row("1.2.1");
  await user.click(inner.getByRole("combobox", { name: "ดูจาก" }));
  await user.click(await screen.findByRole("option", { name: "Body ทั้งก้อน" }));
  await user.type(inner.getByRole("textbox", { name: "ค่า" }), "(");
  await inner.findByRole("alert");
  await retype(user, inner.getByRole("textbox", { name: "ค่า" }), ".*x");
  await user.click(inner.getByRole("button", { name: "ไม่สนตัวพิมพ์เล็กใหญ่" }));
  await screen.findAllByText(/user = ann และ body ตรงกับ regex \.\*x/);
  await user.click(inner.getByRole("checkbox", { name: "ใช้เงื่อนไข 1.2.1" }));
  await waitFor(() => expect(screen.queryByText(/body ตรงกับ/)).toBeNull());
  await user.click(inner.getByRole("checkbox", { name: "ใช้เงื่อนไข 1.2.1" }));

  await user.type(row("1.1").getByRole("textbox", { name: "Key" }), "role");
  await user.click(row("1.1").getByRole("combobox", { name: "เงื่อนไข" }));
  await user.click(await screen.findByRole("option", { name: "ต้องไม่มี" }));
  await screen.findAllByText(/\(ไม่มี role หรือ body ตรงกับ/);
  const match = within(screen.getByRole("group", { name: "วิธีเทียบของกลุ่ม 1" }));
  await user.click(match.getByRole("button", { name: "ตรงทุกข้อ" }));
  await screen.findAllByText(/\(ไม่มี role และ body ตรงกับ/);

  await user.click(await button("ลบเงื่อนไข 1.2.1"));
  await user.click(await button("ลบกลุ่ม 1.2"));
  await user.click(await button("ลบกลุ่ม 1"));
  expect(document.activeElement).toBe(await button("เพิ่มกลุ่ม"));
  expect(screen.queryByRole("group", { name: "1" })).toBeNull();
});

test("a row in a table can refuse a value", async () => {
  const { user, read } = await openMock("/login");
  const part = within(await region("Matcher"));
  await user.click(await button("Fields"));
  const choose = async (item: string) => {
    await user.click(part.getByRole("button", { name: "ตัวเลือกของ user" }));
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };
  await choose("ต้องไม่ใช่ค่านี้");
  await part.findByText("ไม่ใช่");
  await screen.findAllByText("user ≠ ann");
  await choose("ต้องเป็นค่านี้");
  await choose("ต้องไม่ใช่ค่านี้");
  await user.click(await button("รายการ"));
  await pick(user, "guest ตอบด้วย", "401 failed");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login.yaml")).toMatch(/not: ann/),
  );
});
