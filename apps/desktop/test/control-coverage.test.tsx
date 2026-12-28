// @vitest-environment jsdom
import { once } from "node:events";
import { appendFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { ControlClient } from "@mockvia/control-client";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  button,
  folder,
  nav,
  openApp,
  pick,
  region,
  shopFiles,
} from "./open-app.js";

const portTaker = async () => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

async function freePort() {
  const { port, close } = await portTaker();
  await close();
  return port;
}

async function startShop(controlPort: number) {
  const port = await freePort();
  const path = await folder({
    ...shopFiles,
    "mockvia.yaml": `name: shop\nport: ${port}\ncontrolPort: ${controlPort}\n`,
  });
  const write = (more: string) => appendFile(join(path, "mockvia.yaml"), more);
  const app = await openApp({ projects: [path] });
  await app.user.click(await button("เริ่ม"));
  await screen.findByText(`Mock server ทำงานอยู่ที่ http://127.0.0.1:${port}`);
  const send = (user: string) =>
    fetch(`http://127.0.0.1:${port}/login`, {
      method: "POST",
      body: JSON.stringify({ user }),
    });
  return { ...app, send, write, url: `http://127.0.0.1:${port}` };
}

test("the control port is shown, changed and used after a restart", async () => {
  const [old, next] = [await freePort(), await freePort()];
  const { user } = await startShop(old);
  await screen.findByText(new RegExp(`http://127.0.0.1:${old}`));
  const field = screen.getByRole("textbox", { name: "Port ของ control API" });
  await user.clear(field);
  await user.type(field, `${next}{Enter}`);
  await screen.findByText(new RegExp(`port เปลี่ยนเป็น ${next}`));
  await user.click(await button("เริ่มใหม่"));
  await screen.findByText(new RegExp(`http://127.0.0.1:${next}`));
  const reply = await fetch(`http://127.0.0.1:${next}/__mockvia/health`);
  expect(await reply.json()).toMatchObject({ project: "shop" });
});

test("a taken control port is explained, and a restart fixes it", async () => {
  const { port, close } = await portTaker();
  const { user } = await startShop(port);
  await screen.findByText(/mock ใช้ได้ตามปกติ/i);
  await close();
  await user.click(await button("เริ่มใหม่"));
  await waitFor(() =>
    expect(screen.queryByText(/mock ใช้ได้ตามปกติ/i)).toBeNull(),
  );
  await screen.findByText(new RegExp(`http://127.0.0.1:${port}`));
});

test("wires show how often requests used them, and count again", async () => {
  const { user, send } = await startShop(await freePort());
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("/login"));
  await region("ทดสอบ");
  expect(screen.queryByRole("button", { name: "นับใหม่" })).toBeNull();
  await send("ann");
  await send("ann");
  await send("bob");
  await screen.findByTitle("ใช้ 2 ครั้ง");
  await screen.findByTitle("ใช้ 1 ครั้ง");
  await user.click(await button("รายการ"));
  await screen.findByText("ใช้ 2 ครั้ง");
  screen.getByText("ยังไม่เคยใช้");
  await user.click(await button("นับใหม่"));
  await waitFor(() => expect(screen.queryByText("ใช้ 2 ครั้ง")).toBeNull());
  expect(screen.queryByText("ยังไม่เคยใช้")).toBeNull();
});

test("sessions show their overrides, data and requests", async () => {
  const controlPort = await freePort();
  const { user, url } = await startShop(controlPort);
  await user.click(nav("Session"));
  await screen.findByRole("heading", { name: "ยังไม่มี session" });
  const api = new ControlClient(`http://127.0.0.1:${controlPort}`);
  const post = (path: string, session?: string) =>
    fetch(`${url}${path}`, {
      method: "POST",
      body: '{"id":"b"}',
      headers: session === undefined ? {} : { "X-Mockvia-Session": session },
    });
  await post("/cart/1", "test-1");
  await post("/login", "test-2");
  await post("/login");
  await api.withSession("test-1").setOverride("login", "ok");
  await screen.findByText("2 session");
  await user.click(await button("test-2"));
  const details = async () => within(await region("รายละเอียดของ session"));
  (await details()).getByText("ทุก mock ตอบตาม matcher");
  await user.click(await button("test-1"));
  (await details()).getByText("login → ok");
  const store = await button("cart: 2 รายการ");
  await user.click(store);
  await screen.findByRole("textbox", { name: "ข้อมูลของ cart" });
  await user.click(store);

  await user.click(await button("ดู request"));
  await screen.findByText("1 request");
  await user.click(await button("/cart/1"));
  await screen.findByText("session test-1");
  await pick(user, "Session", "ไม่มี session");
  await button("/login");
  await pick(user, "Session", "ทุก session");
  await screen.findByText("3 request");

  await user.click(nav("Session"));
  await user.click(await button("test-1"));
  await user.click(await button("ลบ session"));
  await screen.findByText("1 session");
  await screen.findByText("เลือก session เพื่อดูรายละเอียด");
});

test("presets of a session are named, and a long list is shown in parts", async () => {
  const controlPort = await freePort();
  const { user, write } = await startShop(controlPort);
  await write("presets:\n  down: { login: failed }\n");
  const api = new ControlClient(`http://127.0.0.1:${controlPort}`);
  const own = api.withSession("own");
  await waitFor(() => own.applyPreset("down"));
  await user.click(nav("Session"));
  await user.click(await button("own"));
  await screen.findByText("ใช้ preset down");
  await own.setOverride("login", "ok");
  await screen.findByText("ใช้ preset down ที่แก้เพิ่มแล้ว");
  await Promise.all(
    Array.from({ length: 101 }, (_, index) =>
      api.withSession(`s${index}`).reset(),
    ),
  );
  await user.click(await button("ดูเพิ่ม (เหลือ 2)"));
  await button("own");
});
