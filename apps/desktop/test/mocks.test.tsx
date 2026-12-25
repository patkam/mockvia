// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  button,
  first,
  folder,
  loginYaml,
  nav,
  openApp,
  openMock,
  openShop,
  pick,
  region,
  retype,
  shopFiles,
  textOf,
  writeEditor,
} from "./open-app.js";

const url = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "URL" });

test("a mock is made from nothing, saved and served", async () => {
  const path = await folder({ "mockvia.yaml": "name: shop\n" });
  const { user } = await openApp({ projects: [path] });
  await user.click(nav("Mock ทั้งหมด"));
  await screen.findByRole("heading", { name: "ยังไม่มี mock" });
  await user.click(await button("Mock ใหม่"));
  await screen.findByRole("heading", { name: "get" });
  await retype(user, url(), "no slash");
  expect(url().getAttribute("aria-invalid")).toBe("true");
  await user.clear(url());
  await user.click(url());
  await user.paste("https://api.example.com/orders/:id?page=2");
  expect(url().value).toBe("/orders/:id");
  await screen.findByRole("heading", { name: "get-orders-id" });
  await pick(user, "Method", "POST");
  await screen.findByRole("heading", { name: "post-orders-id" });
  await user.type(
    screen.getByRole("textbox", { name: "ลอง URL" }),
    "/orders/7",
  );
  await screen.findByText(/id = 7/);
  const id = screen.getByRole("textbox", { name: "ชื่อไฟล์ของ mock" });
  await retype(user, id, "Orders");
  await screen.findByText(/^ใช้ได้เฉพาะ a-z/);
  await retype(user, id, "orders");
  await user.click(await button("บันทึก"));
  await screen.findByRole("group", { name: "บังคับ response ของ orders" });
  await first("button", "ทำสำเนา");
  await user.click(nav("Mock ทั้งหมด"));
  await screen.findByText("orders", { exact: true });
});

test("the list searches, shows drafts and forces a response in one click", async () => {
  const { user, write } = await openShop();
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("Mock ใหม่"));
  await user.click(await button("กลับไปที่ mock ทั้งหมด"));
  await screen.findByText("ยังไม่เคยบันทึก");
  await user.click(await button("/"));
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("/login"));
  await pick(user, "Method", "PUT");
  await user.click(nav("Mock ทั้งหมด"));
  await screen.findByText("ยังไม่บันทึก", { exact: true });
  await user.click(await button("ยังไม่บันทึก 2 mock"));

  const forced = await screen.findByRole("group", {
    name: "บังคับ response ของ login",
  });
  const choice = (name: RegExp) => within(forced).getByRole("button", { name });
  await user.click(choice(/เข้าได้/));
  await screen.findByText(/บังคับ response อยู่ 1 mock เงื่อนไข/);
  await user.click(choice(/เข้าได้/));
  await waitFor(() =>
    expect(screen.queryByText(/บังคับ response อยู่/)).toBeNull(),
  );
  await user.click(choice(/failed/));
  await user.click(await button("เลิกบังคับทั้งหมด"));
  await waitFor(() =>
    expect(choice(/ตาม matcher/).getAttribute("aria-pressed")).toBe("true"),
  );
  await user.click(choice(/failed/));
  await user.click(choice(/ตาม matcher/));

  const search = screen.getByRole("searchbox");
  await user.type(search, "cart");
  expect(screen.queryByRole("button", { name: "/login" })).toBeNull();
  await user.type(search, "zz");
  await screen.findByText("ไม่พบ mock ที่ค้นหา");
  await user.clear(search);
  await write(
    "routes/extra.yaml",
    'id: extra\nmethod: GET\nurl: { regex: "/x.*" }\nresponses:\n  ok: {}\nmatchers:\n  - { id: a, response: ok }\n',
  );
  await button("/x.*");
  await screen.findByText("มีจุดที่ควรดู", { selector: "span" });
  await write("routes/login.yaml", "id: login\n");
  await screen.findByText(/ไฟล์ที่แก้ล่าสุดยังใช้ไม่ได้/);
});

test("a mock comes from a pasted cURL command", async () => {
  const { user } = await openShop();
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("สร้างจาก cURL"));
  const dialog = await screen.findByRole("dialog");
  const use = within(dialog).getByRole("button", { name: "Mock ใหม่" });
  await user.click(use);
  await screen.findByText(/อ่านไม่ได้/);
  await user.click(screen.getByRole("textbox", { name: /วางคำสั่ง/ }));
  await user.paste(`curl http://a.co/pay?x=1 --json '{"amount":5}'`);
  await user.click(use);
  await screen.findByRole("heading", { name: "post-pay" });
  await within(await region("ผล")).findByText(/matcher-1 ตรง ตอบ ok/);
  await user.click(await first("button", "ลบ"));
  const confirm = await screen.findByRole("dialog");
  await user.click(within(confirm).getByRole("button", { name: "ยกเลิก" }));
  await user.click(await first("button", "ลบ"));
  const again = await screen.findByRole("dialog");
  await user.click(within(again).getByRole("button", { name: "ลบ" }));
  await screen.findByRole("heading", { name: "Mock ทั้งหมด" });
  expect(screen.queryByText("ยังไม่เคยบันทึก")).toBeNull();
});

test("a mock is copied and deleted", async () => {
  const { user, read } = await openMock("/login");
  await user.click(await first("button", "ทำสำเนา"));
  await screen.findByRole("heading", { name: "login-copy" });
  await screen.findByText(/ใช้ method และ URL เดียวกัน/);
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login-copy.yaml")).toContain("id: login-copy"),
  );
  await screen.findByRole("group", { name: /login-copy/ });
  await user.click(await first("button", "ลบ"));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "ลบ" }));
  await screen.findByRole("heading", { name: "Mock ทั้งหมด" });
  await expect(read("routes/login-copy.yaml")).rejects.toThrow();
});

test("a change from elsewhere is never overwritten without asking", async () => {
  const { user, read, write } = await openMock("/login");
  await pick(user, "Method", "PUT");
  await write("routes/login.yaml", loginYaml.replace("401", "403"));
  await screen.findByText(/ถูกแก้จากที่อื่นระหว่าง/);
  await user.click(await button("บันทึก"));
  await screen.findByText(/เลือกก่อนว่าจะใช้ของใคร/);
  await user.click(await button("ใช้ของที่แก้อยู่"));
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login.yaml")).toContain("method: PUT"),
  );
  await waitFor(() =>
    expect(screen.queryByText("ยังไม่บันทึก", { exact: true })).toBeNull(),
  );
  await write("routes/login.yaml", loginYaml.replace("401", "409"));
  await screen.findAllByText("409");

  await pick(user, "Method", "PATCH");
  await write("routes/login.yaml", loginYaml);
  await user.click(await button("ใช้ตามไฟล์"));
  await screen.findAllByText("401");
  await pick(user, "Method", "PATCH");
  await user.click(await button("ทิ้งที่แก้ไว้"));
  expect(screen.queryByText("ยังไม่บันทึก", { exact: true })).toBeNull();
});

test("a mock deleted elsewhere can be kept or let go", async () => {
  const { user, path, write } = await openMock("/login");
  const { rm } = await import("node:fs/promises");
  await write("mockvia.yaml", "name: shop\n");
  await pick(user, "Method", "PUT");
  await rm(`${path}/routes/login.yaml`);
  await screen.findByText(/ถูกลบจากที่อื่น/);
  await user.click(await button("ใช้ของที่แก้อยู่"));
  await screen.findByText("ยังไม่เคยบันทึก");
  await user.click(await button("บันทึก"));
  await screen.findByRole("group", { name: "บังคับ response ของ login" });
  await rm(`${path}/routes/login.yaml`);
  await screen.findByRole("heading", { name: "ไม่มี mock login แล้ว" });
  await user.click(await button("กลับไปที่ mock ทั้งหมด"));
  await screen.findByRole("heading", { name: "Mock ทั้งหมด" });
});

test("removing a response that a preset uses is told", async () => {
  const { user, read } = await openMock("/login");
  await user.click(await button("รายการ"));
  await user.click(await button("failed"));
  const response = await region("Response");
  await user.click(within(response).getByRole("button", { name: "ลบ" }));
  await user.click(await button("บันทึก"));
  await screen.findByText(/response ที่ preset down เคยบังคับไม่มีแล้ว/);
  expect(await read("routes/login.yaml")).not.toContain("failed");
});

test("a regex mock has its own options", async () => {
  const { user, read } = await openMock("/login");
  await user.click(await first("button", "Regex"));
  await retype(user, url(), "/log(in");
  expect(url().getAttribute("aria-invalid")).toBe("true");
  await retype(user, url(), "/log(in|on)");
  await user.click(screen.getByRole("checkbox", { name: "ไม่สนตัวพิมพ์เล็กใหญ่" }));
  const sample = screen.getByRole("textbox", { name: "ลอง URL" });
  await user.type(sample, "/LOGON");
  await screen.findByText("ตรง", { selector: '[role="status"]' });
  await user.type(sample, "x");
  await screen.findByText("ไม่ตรง", { selector: '[role="status"]' });
  const order = screen.getByRole("textbox", { name: "ลำดับ" });
  await user.type(order, "x");
  await screen.findByText("ลำดับต้องเป็นจำนวนเต็ม");
  await retype(user, order, "3");
  await pick(user, "Store ที่ใช้", "cart");
  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/login.yaml");
    expect(file).toContain("ignoreCase: true");
    expect(file).toContain("order: 3");
    expect(file).toContain("state: cart");
  });
});

test("pasting a URL with params adds them to the first matcher", async () => {
  const { user } = await openMock("/login");
  await user.clear(url());
  await user.click(url());
  await user.paste("/login?guest=2&page=1");
  await user.click(await screen.findByRole("tab", { name: /Params/ }));
  const params = await screen.findByRole("table", { name: "Params" });
  expect(
    within(params).getByRole<HTMLInputElement>("textbox", { name: "ค่า แถว 2" })
      .value,
  ).toBe("1");
  await user.clear(url());
  await user.click(url());
  await user.paste("http://a.co/other");
  expect(url().value).toBe("/other");
});

test("the engine explains what cannot be saved", async () => {
  const { user } = await openMock("/login");
  await writeEditor("Body ที่ต้องตรง", '{"user":"ann"}');
  expect(await textOf("Body ที่ต้องตรง")).toBe('{"user":"ann"}');
  await user.click(await first("tab", "Headers"));
  const headers = await screen.findByRole("table", { name: "Headers" });
  await user.type(
    within(headers).getByRole("combobox", { name: "Key แถว 1" }),
    "bad name",
  );
  await user.click(await button("บันทึก"));
  await screen.findByText("บันทึกไม่ได้");
  await screen.findByText("ทดสอบไม่ได้");
});

test("the app works in English", async () => {
  const path = await folder(shopFiles);
  const { user } = await openApp({ projects: [path], language: "en" });
  await user.click(nav("Mocks"));
  await user.click(await button("/login"));
  await screen.findByRole("region", { name: "Test" });
  await first("button", /200 Signed in/);
});
