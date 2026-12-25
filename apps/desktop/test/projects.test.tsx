// @vitest-environment jsdom
import { rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  button,
  folder,
  nav,
  openApp,
  openShop,
  region,
  retype,
  shopFiles,
} from "./open-app.js";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

test("a new project is created, opened and started", async () => {
  const { user, calls } = await openApp();
  await user.click(await button("สร้างโปรเจกต์ใหม่"));
  const dialog = await screen.findByRole("dialog");
  await user.click(await button("สร้างโปรเจกต์"));
  expect(within(dialog).getAllByRole("alert").length).toBeGreaterThan(1);
  const name = within(dialog).getByRole("textbox", { name: "ชื่อโปรเจกต์" });
  await user.type(name, "a:b");
  within(dialog).getByText(/ชื่อใช้/);
  await retype(user, name, "shop mocks");
  await user.click(await button("เลือกโฟลเดอร์…"));
  calls.folder = await folder();
  await user.click(await button("เลือกโฟลเดอร์…"));
  const path = join(calls.folder, "shop mocks");
  await within(dialog).findByText(path, { exact: false });
  const port = within(dialog).getByRole("textbox", { name: "Port" });
  await retype(user, port, "99999");
  within(dialog).getByText("ต้องเป็นเลข 1 ถึง 65535");
  const free = await freePort();
  await user.clear(port);
  await user.type(port, String(free));
  await user.click(await button("สร้างโปรเจกต์"));
  await screen.findByRole("heading", { name: "shop mocks" });
  expect(calls.saved).toMatchObject({ current: path });

  await user.click(await button("เริ่ม"));
  await screen.findByText(`Mock server ทำงานอยู่ที่ http://127.0.0.1:${free}`);
  expect((await fetch(`http://127.0.0.1:${free}/x`)).status).toBe(404);
  await user.click(await button("คัดลอก URL"));
  await screen.findByText("คัดลอกแล้ว");

  const next = await freePort();
  const saved = screen.getByRole("textbox", { name: "Port" });
  await user.clear(saved);
  await user.type(saved, `${next}{Enter}`);
  await screen.findByText(new RegExp(`port เปลี่ยนเป็น ${next}`));
  await user.click(await button("เริ่มใหม่"));
  await screen.findByText(`http://127.0.0.1:${next}`);
  await user.click(await button("หยุด"));
  await screen.findByText("Mock server หยุดอยู่");
});

test("a folder that already has a project is refused", async () => {
  const location = await folder({ "shop/mockvia.yaml": "name: shop\n" });
  const { user, calls } = await openApp();
  calls.folder = location;
  await user.click(await button("สร้างโปรเจกต์ใหม่"));
  await user.type(screen.getByRole("textbox", { name: "ชื่อโปรเจกต์" }), "shop");
  await user.click(await button("เลือกโฟลเดอร์…"));
  await user.click(await button("สร้างโปรเจกต์"));
  await screen.findByText(/มี project อยู่แล้วที่/);
  await user.click(await button("ยกเลิก"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("an existing folder is opened, or a project is created in it", async () => {
  const shop = await folder(shopFiles);
  const empty = await folder();
  const { user, calls } = await openApp();
  const open = async () => user.click(await button("เปิดโปรเจกต์ที่มีอยู่"));
  await open();
  calls.folder = empty;
  await open();
  await screen.findByRole("dialog", { name: "ไม่มี mockvia.yaml" });
  await user.click(await button("สร้างโปรเจกต์ที่นี่"));
  await screen.findByRole("dialog", { name: "สร้างโปรเจกต์ใหม่" });
  await user.click(await button("ยกเลิก"));
  await open();
  calls.folder = shop;
  await user.click(await button("เลือกโฟลเดอร์อื่น"));
  await screen.findByRole("heading", { name: "shop" });
  expect(calls.title).toBe("Mockvia — shop");
});

test("a broken project says what to fix and reads the fix by itself", async () => {
  const { write } = await openShop();
  await write("routes/login.yaml", "id: login\nmethod: POST\n");
  await screen.findByText(/ไฟล์ที่แก้ล่าสุดยังใช้ไม่ได้/);
  await write("routes/login.yaml", shopFiles["routes/login.yaml"]);
  await waitFor(() =>
    expect(screen.queryByText(/ไฟล์ที่แก้ล่าสุดยังใช้ไม่ได้/)).toBeNull(),
  );
});

test("a project that starts out broken opens once it is fixed", async () => {
  const path = await folder({ "mockvia.yaml": "port: x\n" });
  await openApp({ projects: [path] });
  await screen.findByRole("heading", { name: "อ่านโปรเจกต์ไม่ได้" });
  await writeFile(join(path, "mockvia.yaml"), "name: fixed\n");
  await screen.findByRole("heading", { name: "fixed" });
});

test("projects that cannot be read can be replaced or removed", async () => {
  const broken = await folder({ "mockvia.yaml": "port: x\n" });
  const empty = await folder();
  const { user, calls } = await openApp({ projects: [broken, empty] });
  await screen.findByRole("heading", { name: "อ่านโปรเจกต์ไม่ได้" });
  await screen.findAllByText(/mockvia.yaml/);
  await user.click(await button("เอาออกจากรายการ"));
  await screen.findByRole("heading", { name: "เริ่มจากโปรเจกต์" });
  const [recent] = within(screen.getByRole("main")).getAllByRole("listitem");
  await user.click(within(recent as HTMLElement).getByRole("button"));
  await screen.findByRole("heading", { name: "ไม่มี mockvia.yaml" });
  await user.click(await button("สร้างโปรเจกต์ที่นี่"));
  await user.click(await button("สร้างโปรเจกต์"));
  await screen.findByRole("heading", { name: "Mock server" });
  expect(calls.saved).toMatchObject({ current: empty });
});

test("the project page renames, shows the folder and removes from the list", async () => {
  const { user, calls, path, read } = await openShop();
  const name = screen.getByRole("textbox", { name: "ชื่อโปรเจกต์" });
  await user.clear(name);
  await user.type(name, "ร้านค้า{Enter}");
  await screen.findByRole("heading", { name: "ร้านค้า" });
  expect(await read("mockvia.yaml")).toContain("ร้านค้า");
  await user.click(await button("เปิดในโฟลเดอร์"));
  expect(calls.shown).toEqual([path]);
  await user.click(await button("ดู mock"));
  await screen.findByRole("heading", { name: "Mock ทั้งหมด" });
  await user.click(nav("โปรเจกต์"));
  await user.click(await button("เอาออกจากรายการ"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("เอาออกจากรายการ"));
  const dialog = await screen.findByRole("dialog");
  await user.click(
    within(dialog).getByRole("button", { name: "เอาออกจากรายการ" }),
  );
  await screen.findByRole("heading", { name: "เริ่มจากโปรเจกต์" });
});

test("switching projects leaves the open mock", async () => {
  const other = await folder({ "mockvia.yaml": "name: other\n" });
  const first = await folder(shopFiles);
  const { user } = await openApp({ projects: [first, other] });
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("/login"));
  await region("ทดสอบ");
  await user.click(nav(/สลับโปรเจกต์/));
  const [, item] = await screen.findAllByRole("menuitem");
  await user.click(item as HTMLElement);
  await screen.findByRole("heading", { name: "ยังไม่มี mock" });
});

test("a failed action is shown and can be closed", async () => {
  const { user } = await openShop({
    platform: {
      showInFolder: async () => {
        throw new Error("no window");
      },
    },
  });
  await user.click(await button("เปิดในโฟลเดอร์"));
  const dialog = await screen.findByRole("dialog", { name: "ทำไม่สำเร็จ" });
  within(dialog).getByText(/no window/);
  await user.click(await button("ปิด"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a project whose folder is gone says so", async () => {
  const path = await folder({ "mockvia.yaml": "name: a\n" });
  await rm(path, { recursive: true });
  await openApp({ projects: [path] });
  await screen.findByRole("heading", { name: "ไม่พบโฟลเดอร์" });
});
