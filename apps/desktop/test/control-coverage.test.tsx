// @vitest-environment jsdom
import { once } from "node:events";
import { createServer } from "node:net";
import { screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { button, folder, nav, openApp, region, shopFiles } from "./open-app.js";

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
  const app = await openApp({ projects: [path] });
  await app.user.click(await button("เริ่ม"));
  await screen.findByText(`Mock server ทำงานอยู่ที่ http://127.0.0.1:${port}`);
  const send = (user: string) =>
    fetch(`http://127.0.0.1:${port}/login`, {
      method: "POST",
      body: JSON.stringify({ user }),
    });
  return { ...app, send };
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
