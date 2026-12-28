// @vitest-environment jsdom
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { button, nav, openShop, pick, region, retype } from "./open-app.js";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const undo of cleanups.splice(0)) undo();
});

async function startApi() {
  const api = createServer((request, response) => {
    if (request.url === "/logo") {
      response.end(Buffer.from([0x89, 0xff]));
      return;
    }
    response.setHeader("Content-Type", "application/json");
    response.setHeader("X-Total", "9");
    if (request.url === "/none") response.statusCode = 204;
    response.end(
      request.url === "/none"
        ? undefined
        : JSON.stringify({ url: request.url, token: "abc" }),
    );
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  cleanups.push(() => {
    api.closeAllConnections();
    api.close();
  });
  return `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
}

async function openRecord() {
  const app = await openShop();
  const port = 20_000 + Math.floor(Math.random() * 30_000);
  await app.write("mockvia.yaml", `name: shop\nport: ${port}\n`);
  await screen.findByDisplayValue(String(port));
  await app.user.click(nav("อัดจาก API จริง"));
  await screen.findByText(/ใส่ URL ของ API จริงก่อน/);
  const target = await startApi();
  const visit = async (...urls: string[]) => {
    for (const url of urls) {
      await (await fetch(`http://127.0.0.1:${port}${url}`)).arrayBuffer();
    }
  };
  const setTarget = async () => {
    const field = screen.getByRole("textbox", { name: "URL ของ API จริง" });
    await app.user.type(field, `${target}{Enter}`);
    await button("เลิกส่งต่อ");
  };
  return { ...app, target, visit, setTarget };
}

test("the target, its headers and the paths are set in the app", async () => {
  const { user, read, target, setTarget } = await openRecord();
  const start = screen.getByRole<HTMLButtonElement>("button", {
    name: "เริ่มอัด",
  });
  expect(start.disabled).toBe(true);
  const field = screen.getByRole("textbox", { name: "URL ของ API จริง" });
  await user.type(field, "api.test{Enter}");
  await screen.findByText(/ต้องเป็น URL ที่ขึ้นต้นด้วย/);
  await user.clear(field);
  await setTarget();

  await user.click(await button("เพิ่ม header"));
  await user.click(await button("บันทึก"));
  await screen.findByText("ต้องใส่ค่านี้");
  const name = screen.getByRole("textbox", { name: "ชื่อ header" });
  await retype(user, name, "a b");
  await screen.findByText(/ใช้ชื่อนี้ไม่ได้/);
  await retype(user, name, "X-Api-Key");
  const value = screen.getByLabelText("ค่า");
  await user.type(value, "ก");
  await screen.findByText(/ใช้ภาษาไทยหรือขึ้นบรรทัดใหม่ไม่ได้/);
  await retype(user, value, "k-123");
  await user.click(await button("บันทึก"));
  await button("ลบ X-Api-Key");
  expect(await read(".env")).toContain("k-123");
  expect(await read("mockvia.yaml")).not.toContain("k-123");

  const paths = screen.getByRole("textbox", { name: "อัดเฉพาะ path" });
  await user.type(paths, "api{Enter}");
  await screen.findByText(/path ต้องขึ้นต้นด้วย/);
  await retype(user, paths, "/api/*, /users");
  await user.keyboard("{Enter}");
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toContain("- /users"),
  );
  await user.clear(paths);
  await user.keyboard("{Enter}");
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).not.toContain("- /users"),
  );
  await user.click(await button("ลบ X-Api-Key"));
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toMatch(
      new RegExp(`target: ${target}\\n$`),
    ),
  );
  await user.click(await button("เลิกส่งต่อ"));
  await screen.findByText(/ใส่ URL ของ API จริงก่อน/);
});

test("a header without a value is pointed out", async () => {
  const { write } = await openRecord();
  await write(
    "mockvia.yaml",
    `name: shop\nproxy:\n  target: http://api.test\n  headers: { Authorization: "\${GONE}" }\n`,
  );
  await screen.findByText("ยังไม่มีค่าของ GONE");
});

test("real answers are recorded, reviewed and saved", async () => {
  const { user, read, visit, setTarget } = await openRecord();
  await setTarget();
  await user.click(await button("เริ่มอัด"));
  await screen.findByText("กำลังอัด", { selector: "strong" });
  await visit("/orders/1", "/orders/2", "/logo", "/none", "/a?q=1", "/a?q=2");
  await screen.findByText("อัดไม่ได้ 1 รายการ");
  await button("บันทึก 4 mock");

  await user.click(await button("รวมเป็น /orders/:id"));
  const orders = async () => within(await region("GET /orders/:id"));
  await (await orders()).findByText("รวมจาก 2 path");
  await user.click(await button("แยกคืน"));
  await region("GET /orders/1");
  await user.click(await button("รวมเป็น /orders/:id"));

  await (await orders()).findByText(/พบค่าลับและแทนด้วย \*\*\* แล้ว: token/);
  await user.click((await orders()).getByLabelText("แทนค่าลับด้วย ***"));
  await (await orders()).findByText(/จะบันทึกค่าลับลงไฟล์: token/);
  await user.click((await orders()).getByRole("button", { name: "ok" }));
  await (await orders()).findByText("X-Total: 9");
  await user.click((await orders()).getByLabelText("แทนค่าลับด้วย ***"));
  await (await orders()).findByText(/พบค่าลับ/);

  const queries = within(await region("GET /a"));
  queries.getByText("q = 1 · Default");
  queries.getByText("q = 2");
  const none = within(await region("GET /none"));
  await user.click(none.getByRole("button", { name: "no-content" }));
  await none.findByText("ไม่มี body");

  await user.click(screen.getByLabelText("เลือก get-none"));
  await user.click(screen.getByLabelText("เลือก get-a"));
  await user.click(await button("บันทึก 1 mock"));
  await screen.findByText("บันทึกแล้ว 1 mock");
  const saved = await read("routes/get-orders-id.yaml");
  expect(saved).toContain('token: "***"');
  await user.click(screen.getByLabelText("เลือก get-none"));
  await user.click(await button("ทิ้งที่เลือก"));
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "GET /none" })).toBeNull(),
  );

  await user.click(await button("หยุดอัด"));
  await button("เริ่มอัด");
  await user.click(await button("ดู mock ทั้งหมด"));
  await button("/orders/:id");
  await user.click(nav("Request log"));
  await pick(user, "ผลการเลือก", "ส่งต่อ API จริง");
  await screen.findByText("6 request");
});

test("recording waits for a server that was stopped", async () => {
  const { user, setTarget } = await openRecord();
  await setTarget();
  await user.click(await button("เริ่มอัด"));
  await screen.findByText("กำลังอัด", { selector: "strong" });
  await user.click(nav("โปรเจกต์"));
  await user.click(await button("หยุด"));
  await user.click(await button("กำลังอัดจาก API จริง"));
  await user.click(await button("เริ่ม mock server"));
  await screen.findByText("กำลังอัด", { selector: "strong" });
});
