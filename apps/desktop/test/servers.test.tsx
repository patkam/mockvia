// @vitest-environment jsdom
import { startControlApi } from "@mockvia/control-api";
import { startProject } from "@mockvia/engine";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  button,
  folder,
  nav,
  openApp,
  pick,
  region,
  retype,
  shopFiles,
} from "./open-app.js";

const token = "a-token-for-the-team";
const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

interface Deployment {
  readOnly?: boolean;
  files?: Record<string, string>;
  controlPort?: number;
}

async function deploy({
  readOnly = false,
  files = shopFiles,
  controlPort = 0,
}: Deployment = {}) {
  const team = await startProject(await folder(files), {
    settings: { port: 0 },
    isWatched: false,
  });
  const control = await startControlApi(
    {
      engine: team.engine,
      mockServer: team,
      version: "1.2.3",
      problems: () => [],
      reload: async () => ({
        warnings: await team.reload(),
        commit: "abcdef1234567",
      }),
    },
    controlPort,
    { token, readOnly },
  );
  const stop = async () => {
    await control.close();
    await team.close();
  };
  cleanups.push(stop);
  const send = (session: string, user: string) =>
    fetch(`${team.url}/login`, {
      method: "POST",
      headers: { "X-Mockvia-Session": session },
      body: JSON.stringify({ user }),
    });
  return { url: control.url, team, send, stop };
}

const status = () => within(screen.getByRole("contentinfo"));

async function openServer(deployment?: Deployment) {
  const server = await deploy(deployment);
  const { url } = server;
  const tokens = new Map([[url, token]]);
  const app = await openApp({
    saved: { projects: [{ path: url, name: "shop" }], current: url },
    platform: { readToken: async (path) => tokens.get(path) ?? null },
  });
  await screen.findByRole("heading", { name: "shop" });
  return { ...server, ...app, tokens };
}

test("a QA connects to the team server and sees a friend's requests by session", async () => {
  const { url, team, send } = await deploy();
  const { user, calls } = await openApp();
  await user.click(await button("เชื่อมต่อ server ของทีม"));
  const address = screen.getByLabelText("URL ของ control API");
  await user.click(await button("เชื่อมต่อ"));
  await screen.findByText(/ต้องขึ้นต้นด้วย/);
  await retype(user, address, "http://mocks.example.com:4100");
  await screen.findByText(/ไม่เข้ารหัส/);
  await retype(user, address, `${url}/`);
  expect(screen.queryByText(/ไม่เข้ารหัส/)).toBeNull();
  await user.click(await button("เชื่อมต่อ"));
  await screen.findByText("Token ใช้ไม่ได้");
  expect(calls.saved).toBeUndefined();
  await user.type(screen.getByLabelText("Token"), token);
  await user.click(await button("เชื่อมต่อ"));

  await screen.findByRole("heading", { name: "shop" });
  expect(calls.tokens).toEqual(new Map([[url, token]]));
  expect(JSON.stringify(calls.saved)).toContain(url);
  expect(JSON.stringify(calls.saved)).not.toContain(token);
  await screen.findByText(team.url);
  await status().findByText(`กำลังใช้ server ของทีม ${url}`);
  expect(status().queryByText("ทำงานในเครื่องนี้")).toBeNull();
  for (const name of ["อัดจาก API จริง", "ตรวจ mock เก่า", "State"]) {
    expect(
      within(screen.getByRole("navigation")).queryByRole("button", { name }),
    ).toBeNull();
  }

  await user.click(nav("Request log"));
  await screen.findByRole("heading", { name: "ยังไม่มี request" });
  await send("friend", "ann");
  await send("other", "bob");
  await screen.findByText("2 request");
  await pick(user, "Session", "friend");
  await screen.findByText("1 request");
  await user.click(await button("/login"));
  const details = within(await region("รายละเอียด"));
  await details.findByText("session friend");
  expect(details.queryByRole("button", { name: "เปิด mock" })).toBeNull();
  expect(details.queryByRole("button", { name: /สร้าง mock/ })).toBeNull();

  await user.click(nav("Session"));
  await user.click(await button("friend"));
  await user.click(await button("cart: 1 รายการ"));
  await user.click(await button("ลบ session"));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "friend" })).toBeNull(),
  );
  await user.click(nav("Request log"));
  await user.click(await button("ล้าง log"));
  await screen.findByRole("heading", { name: "ยังไม่มี request" });
});

test("overrides, presets and coverage of the server", async () => {
  const { user, team, send } = await openServer();
  await send("friend", "ann");
  await user.click(await button("ดู mock"));
  await screen.findByText(/ให้แก้ในโปรเจกต์บนเครื่อง/);
  expect(screen.queryByRole("button", { name: "Mock ใหม่" })).toBeNull();
  await user.click(await button("401 failed"));
  await status().findByText("บังคับ response อยู่ 1 mock");
  expect(team.engine.shared.overrides).toEqual({ login: "failed" });
  await fetch(`${team.url}/login`, { method: "POST" });
  await screen.findByText(/บังคับ → failed/);
  await user.click(await button("เริ่มนับใหม่"));
  await waitFor(() => expect(screen.queryByText(/บังคับ → failed/)).toBeNull());
  await user.type(screen.getByRole("searchbox"), "zz");
  await screen.findByText("ไม่พบ mock ที่ค้นหา");
  await user.click(await button("เลิกบังคับทั้งหมด"));

  await user.click(nav("Preset"));
  await user.click(await button("ใช้ down"));
  await screen.findByText("ใช้อยู่");
  expect(team.engine.shared.activePreset?.name).toBe("down");
  for (const name of ["สร้าง preset", "แก้ down", "ลบ down"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }

  await user.click(nav("Server ของทีม"));
  await user.click(await button("โหลด mock ใหม่"));
  await screen.findByText("โหลดแล้ว 2 mock · commit abcdef1");
});

test("a read-only server can only be looked at", async () => {
  const { user, send } = await openServer({ readOnly: true });
  await screen.findByText(/ปิดการเปลี่ยนไว้/);
  await status().findByText("ดูได้อย่างเดียว");
  await send("friend", "ann");
  const isDisabled = async (name: string) =>
    (await screen.findByRole<HTMLButtonElement>("button", { name })).disabled;
  await user.click(nav("Mock ทั้งหมด"));
  expect(await isDisabled("401 failed")).toBe(true);
  expect(await isDisabled("เริ่มนับใหม่")).toBe(true);
  await user.click(nav("Preset"));
  expect(await isDisabled("ใช้ down")).toBe(true);
  await user.click(nav("Request log"));
  expect(await isDisabled("ล้าง log")).toBe(true);
  await user.click(nav("Session"));
  await user.click(await button("friend"));
  expect(await isDisabled("ลบ session")).toBe(true);
});

test("switching between a server and this computer", async () => {
  const { url } = await deploy();
  const path = await folder(shopFiles);
  const { user, calls } = await openApp({
    saved: {
      projects: [
        { path, name: "mine" },
        { path: url, name: "theirs" },
      ],
      current: path,
    },
    platform: { readToken: async () => token },
  });
  await screen.findByRole("heading", { name: "Mock server" });
  await status().findByText("ทำงานในเครื่องนี้");
  await user.click(nav("State"));
  await user.click(nav(/^สลับโปรเจกต์/));
  await user.click(await screen.findByRole("menuitem", { name: /theirs/ }));
  await screen.findByRole("button", { name: "โหลด mock ใหม่" });
  await status().findByText(/กำลังใช้ server ของทีม/);
  await user.click(nav(/^สลับโปรเจกต์/));
  await user.click(await screen.findByRole("menuitem", { name: "shop" }));
  await screen.findByRole("heading", { name: "Mock server" });
  await status().findByText("ทำงานในเครื่องนี้");

  await user.click(nav("ตั้งค่า"));
  await user.click(await button("เปิด shop"));
  await screen.findByRole("button", { name: "โหลด mock ใหม่" });
  await user.click(nav("ตั้งค่า"));
  expect(screen.queryByRole("heading", { name: "โปรเจกต์นี้" })).toBeNull();
  await user.click(await button("เอา shop ออก"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("เอา shop ออก"));
  await user.click(await button("เอาออกจากรายการ"));
  await screen.findByText("ยังไม่มี server");
  expect(JSON.stringify(calls.saved)).not.toContain(url);
});

test("a server that stops, and a token that was changed", async () => {
  const { user, url, stop, tokens } = await openServer({
    files: { "mockvia.yaml": "name: shop\n" },
  });
  await user.click(await button("ดู mock"));
  await screen.findByRole("heading", { name: "server นี้ยังไม่มี mock" });
  await user.click(nav("Preset"));
  await screen.findByText(/เพิ่ม preset ในโปรเจกต์บนเครื่อง/);
  await stop();
  await screen.findByRole("heading", { name: "ต่อ server ไม่ได้" });
  await status().findByText(`ต่อ server ของทีม ${url} ไม่ได้`);
  await deploy({ controlPort: Number(new URL(url).port) });
  await status().findByText(/กำลังใช้ server ของทีม/);
  await user.click(nav("Server ของทีม"));
  await user.click(await button("เปลี่ยน token"));
  await user.type(screen.getByLabelText("Token"), "another-token-for-it");
  await user.click(await button("เชื่อมต่อ"));
  await screen.findByText(/ขอ token จากคนที่ดูแล/);
  await user.click(await button("ยกเลิก"));
  expect(tokens.get(url)).toBe(token);
  await screen.findByRole("button", { name: "โหลด mock ใหม่" });
});

test("a missing token is asked for, and a keychain that fails is told", async () => {
  const { url } = await deploy();
  const { user } = await openApp({
    saved: { projects: [{ path: url, name: "shop" }], current: url },
    platform: {
      saveToken: async () => {
        throw new Error("the keychain is locked");
      },
    },
  });
  await screen.findByRole("heading", { name: "Token ใช้ไม่ได้" });
  await user.click(await button("เปลี่ยน token"));
  await user.type(screen.getByLabelText("Token"), token);
  await user.click(await button("เชื่อมต่อ"));
  await screen.findByText(/เปิดแอปครั้งหน้าต้องใส่ token ใหม่/);
  await user.click(await button("ปิด"));
  await screen.findByRole("button", { name: "โหลด mock ใหม่" });
});
