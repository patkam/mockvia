// @vitest-environment jsdom
import { once } from "node:events";
import { createServer } from "node:net";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { WebSocket } from "ws";
import {
  button,
  first,
  folder,
  nav,
  openApp,
  openShop,
  pick,
  region,
  retype,
  writeEditor,
} from "./open-app.js";

const opened: WebSocket[] = [];

afterEach(() => {
  for (const socket of opened.splice(0)) socket.terminate();
});

function connect(url: string) {
  const socket = new WebSocket(url);
  const received: string[] = [];
  opened.push(socket);
  socket.on("error", () => undefined);
  socket.on("message", (data) => received.push(String(data)));
  return { socket, received };
}

const shopWith = `id: order-status
method: GET
url: /orders/:id/status
websocket: { connect: hello }
default: other
responses:
  hello: { messages: [{ body: { status: pending } }, { body: { status: sent }, delayMs: 5 }] }
  other: { messages: [{ body: "not known" }] }
  pong: { label: { th: ตอบ ping }, messages: [{ body: { type: pong, id: "{{body.id}}" } }] }
  bye: { messages: [{ close: { code: 4001, reason: done } }] }
  cut: { messages: [{ fault: reset }] }
matchers:
  - id: ping
    body: { fields: { type: ping } }
    response: pong
  - id: vip
    when: connect
    query: { vip: "1" }
    response: pong
`;

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function openStatus() {
  const [port, controlPort] = [await freePort(), await freePort()];
  const path = await folder({
    "mockvia.yaml": `name: shop\nport: ${port}\ncontrolPort: ${controlPort}\n`,
    "routes/order-status.yaml": shopWith,
  });
  const app = await openApp({ projects: [path] });
  await app.user.click(await button("เริ่ม"));
  await screen.findByText(`Mock server ทำงานอยู่ที่ http://127.0.0.1:${port}`);
  await app.user.click(nav("Mock ทั้งหมด"));
  await app.user.click(await button("/orders/:id/status"));
  return { ...app, url: `ws://127.0.0.1:${port}/orders/7/status` };
}

test("QA builds an order status mock without editing YAML", async () => {
  const { user, read } = await openShop();
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("WebSocket mock ใหม่"));
  await retype(
    user,
    await screen.findByRole("textbox", { name: "URL" }),
    "/orders/:id/status",
  );
  await user.click(await button("รายการ"));
  await user.click(await button("message"));
  await writeEditor("ข้อความ 1", '{"status":"pending"}');
  await user.click(await button("เพิ่มข้อความ"));
  await writeEditor("ข้อความ 2", '{"status":');
  await screen.findByText(/message, ข้อความ 2: JSON ใน body/);
  await writeEditor("ข้อความ 2", '{"status":"sent"}');
  await retype(
    user,
    await screen.findByRole("textbox", { name: "เวลารอก่อน ข้อความ 2 (ms)" }),
    "2000",
  );

  const panel = within(await region("ทดสอบ"));
  await panel.findByText("หลัง 2000 ms");
  await panel.findByText("เมื่อเชื่อมต่อ ส่ง message");

  await user.click(await button("เพิ่ม response"));
  await user.click(
    await screen.findByRole("menuitem", { name: "ปิดการเชื่อมต่อ (1011)" }),
  );
  const code = await screen.findByRole("textbox", {
    name: "Close code ของ ข้อความ 1",
  });
  await retype(user, code, "1005");
  await screen.findAllByText(/close code ใช้ได้เฉพาะ/);
  await retype(user, code, "4001");
  const reason = screen.getByRole("textbox", { name: "เหตุผลของ ข้อความ 1" });
  await retype(user, reason, "ก".repeat(42));
  await screen.findAllByText(/เหตุผลยาวได้ไม่เกิน/);
  await retype(user, reason, "bye");
  await user.click(await button("เพิ่มข้อความ"));
  await pick(user, "ชนิดของ ข้อความ 1", "ส่งข้อความธรรมดา");
  await user.type(
    await screen.findByRole("textbox", { name: "ข้อความ 1" }),
    "closing {{{{nope}}",
  );
  await user.click(await button("เลื่อน ข้อความ 2 ขึ้น"));
  await screen.findAllByText(/อยู่หลังรายการที่จบการส่งแล้ว/);
  await user.click(await button("เลื่อน ข้อความ 1 ลง"));
  await user.click(await button("ลบ ข้อความ 1"));
  await user.click(await screen.findByRole("tab", { name: "ตั้งค่า" }));
  expect(screen.queryByRole("combobox", { name: "ปัญหาเครือข่าย" })).toBeNull();

  await user.click(await button("เพิ่ม matcher"));
  await user.click(await first("button", "JSON"));
  await writeEditor("Body ที่ต้องตรง", '{"type":"cancel"}');
  await pick(user, "matcher-1 ตอบด้วย", "ปิด closed");
  await user.click(await button("เติมให้"));
  await panel.findByText("matcher-1 ตรง ตอบ closed");
  await panel.findByText("4001 bye", { exact: false });
  await pick(user, "Default ตอบด้วย", "2 ข้อความ message");
  await pick(user, "เมื่อเชื่อมต่อ ตอบด้วย", "ยังไม่เลือก");
  await user.click(panel.getByRole("button", { name: "เชื่อมต่อ" }));
  await panel.findByText("เชื่อมต่อได้ แต่ไม่ส่งข้อความ");
  await pick(user, "เมื่อเชื่อมต่อ ตอบด้วย", "2 ข้อความ message");

  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/ws-orders-id-status.yaml")).toContain(
      "connect: message",
    ),
  );
  const saved = await read("routes/ws-orders-id-status.yaml");
  expect(saved).toContain("delayMs: 2000");
  expect(saved).toContain("type: cancel");
  expect(saved).toContain("code: 4001");
  expect(saved).not.toContain("status: 200");

  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("WebSocket"));
  expect(screen.queryByRole("button", { name: "/login" })).toBeNull();
  await button("/orders/:id/status");
});

test("a message is sent by hand to one connection, and the log shows both ways", async () => {
  const { user, url } = await openStatus();
  const card = await region("ส่งข้อความเอง");
  await within(card).findByText(/ยังไม่มีแอปเชื่อมต่ออยู่/);
  const one = connect(url);
  const two = connect(`${url}?vip=1`);
  await pick(user, "ส่งไปที่", "ทุกการเชื่อมต่อที่เปิดอยู่ (2)");
  await writeEditor("ข้อความที่จะส่งเอง", '{"status":"late"}');
  await user.click(await button("ส่ง"));
  await screen.findByText("ส่งไป 2 การเชื่อมต่อแล้ว");
  await waitFor(() => {
    expect(one.received).toContain('{"status":"late"}');
    expect(two.received).toContain('{"status":"late"}');
  });
  one.socket.send('{"type":"ping","id":7}');
  one.socket.send("what?");
  await waitFor(() => expect(one.received).toContain("not known"));

  await user.click(nav("Request log"));
  await user.click(await button("/orders/7/status"));
  const messages = await screen.findByRole("list", { name: "ข้อความ" });
  await within(messages).findAllByText("ping → pong");
  await within(messages).findByText("what?");
  within(messages).getByText("ส่งเอง");
  expect(within(messages).getAllByText("เมื่อเชื่อมต่อ → hello")).toHaveLength(2);
  await pick(user, "สิ่งที่จะส่ง", "bye (ปิด)");
  await user.click(await button("ส่ง"));
  await screen.findByText("Mock ปิดการเชื่อมต่อ 4001 done");
  await within(messages).findByText("4001 done", { exact: false });
  await screen.findByText("ปิดแล้ว");

  const added = within(messages).getAllByRole("button", {
    name: "เพิ่มเป็น matcher",
  });
  await user.click(added[1] as HTMLElement);
  const regex = await screen.findByRole<HTMLTextAreaElement>("textbox", {
    name: "Regex ของ body",
  });
  expect(regex.value).toBe("what\\?");
  await within(await region("ทดสอบ")).findByDisplayValue("what?");
  const matcher = within(await region("Matcher"));
  await user.click(matcher.getByRole("button", { name: "เชื่อมต่อ" }));
  await waitFor(() =>
    expect(matcher.queryByRole("tab", { name: /ข้อความ/ })).toBeNull(),
  );

  two.socket.close(1000, "gone");
  await user.click(nav("Request log"));
  await user.click(await button("/orders/7/status?vip=1"));
  await screen.findByText("แอปที่ทดสอบปิดการเชื่อมต่อ 1000 gone");
  await user.click(await button("เพิ่มเป็น matcher"));
  await button(/ตอนเชื่อมต่อ vip/);
});
