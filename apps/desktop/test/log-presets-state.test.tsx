// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  button,
  folder,
  nav,
  openApp,
  openShop,
  pick,
  region,
  textOf,
  writeEditor,
} from "./open-app.js";

async function openServed() {
  const app = await openShop();
  const port = 20_000 + Math.floor(Math.random() * 12_000);
  await app.write(
    "mockvia.yaml",
    `name: shop\nport: ${port}\npresets:\n  down: { login: failed }\n`,
  );
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: "Port" }).value,
    ).toBe(String(port)),
  );
  await app.user.click(await button("เริ่ม"));
  await screen.findByText(/ทำงานอยู่ที่/);
  const send = (url: string, body?: string, headers = {}) =>
    fetch(`http://127.0.0.1:${port}${url}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      ...(body === undefined ? {} : { body }),
    });
  return { ...app, send };
}

test("requests appear live and explain who answered", async () => {
  const { user, send, calls } = await openServed();
  await user.click(nav("Request log"));
  await screen.findByRole("heading", { name: "ยังไม่มี request" });
  await send("/login?guest=0", '{"user":"ann"}', { Authorization: "Bearer x" });
  await send("/login?guest=0", '{"user":"bob"}');
  await send("/orders?page=2", '{"id":7}');
  await screen.findByText("3 request");
  await screen.findByText("right → ok");

  await user.click(await button("/orders?page=2"));
  const details = async () => within(await region("รายละเอียด"));
  await (await details()).findByText(/ไม่มี mock ที่ method และ URL ตรง/);
  const rows = screen.getAllByRole("button", { name: "/login?guest=0" });
  await user.click(rows[0] as HTMLElement);
  await (await details()).findByText(/จึงใช้ default/);
  await (await details()).findAllByText(/ไม่ตรง/);
  await user.click(rows[1] as HTMLElement);
  await user.click((await details()).getByRole("tab", { name: "Request" }));
  await (await details()).findByText("***");
  expect(await textOf("Body ของ request")).toContain("ann");
  await user.click((await details()).getByRole("tab", { name: "Response" }));
  await (await details()).findByText(/ ms$/);
  await user.click(await button("คัดลอก cURL"));
  expect(await navigator.clipboard.readText()).toContain("curl -X POST");

  await pick(user, "Status", "4xx");
  await screen.findByText("2 request");
  await pick(user, "ผลการเลือก", "ไม่มี mock");
  await screen.findByText("1 request");
  await user.type(screen.getByRole("searchbox"), "zz");
  await screen.findByText("ไม่มี request ที่ตรงกับตัวกรอง");

  await user.click(await button("ส่งออก HAR"));
  calls.saveTo = join(await folder(), "a.har");
  await user.click(await button("ส่งออก HAR"));
  expect(calls.fileNames).toEqual(["shop.har", "shop.har"]);
  await waitFor(async () =>
    expect(await readFile(calls.saveTo as string, "utf8")).toContain("/orders"),
  );
  await user.click(await button("ล้าง log"));
  await screen.findByRole("heading", { name: "ยังไม่มี request" });
});

test("a logged request becomes a mock or a matcher", async () => {
  const { user, send } = await openServed();
  await send("/login", '{"user":"bob"}');
  await send("/orders?page=2", '{"id":7}');
  await user.click(nav("Request log"));
  await user.click(await button("/orders?page=2"));
  await user.click(await button("สร้าง mock จาก request นี้"));
  await screen.findByRole("heading", { name: "post-orders" });
  await within(await region("ผล")).findByText(/matcher-1 ตรง ตอบ ok/);
  await user.click(nav("Request log"));
  await user.click(await button("/login"));
  await user.click(await button("เพิ่มเป็น matcher"));
  await screen.findByText("matcher-3");
  await user.click(nav("Request log"));
  await user.click(await button("/login"));
  await user.click(await button("เปิด mock"));
  await screen.findByText("matcher-3");
});

test("a long log is shown a part at a time", async () => {
  const { user, send } = await openServed();
  await Promise.all(Array.from({ length: 203 }, () => send("/x")));
  await user.click(nav("Request log"));
  await user.click(await button("ดูเพิ่ม (เหลือ 3)"));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /ดูเพิ่ม/ })).toBeNull(),
  );
});

test("an answer that never came is told apart", async () => {
  const { user, send, write } = await openServed();
  await write(
    "routes/cut.yaml",
    "id: cut\nmethod: POST\nurl: /cut\ndefault: ok\nresponses:\n  ok: { fault: reset }\n",
  );
  await user.click(nav("Mock ทั้งหมด"));
  await button("/cut");
  await expect(send("/cut")).rejects.toThrow();
  await user.click(nav("Request log"));
  await user.click(await button("/cut"));
  await user.click(await screen.findByRole("tab", { name: "Response" }));
  await screen.findByText("ไม่ได้ตอบ");
  await pick(user, "Status", "ไม่ได้ตอบ");
  await screen.findByText("1 request");
  await user.click(await screen.findByRole("tab", { name: "Request" }));
  await screen.findByText("ไม่มี body");
});

test("a preset is applied, changed, saved from overrides and deleted", async () => {
  const { user, read } = await openShop();
  await user.click(nav("Preset"));
  await user.click(await button("ใช้ down"));
  await screen.findByText("ใช้อยู่");
  await user.click(nav("Mock ทั้งหมด"));
  await screen.findByText(/ใช้ preset down อยู่/);
  const forced = screen.getByRole("group", { name: /ของ login/ });
  await user.click(within(forced).getByRole("button", { name: /เข้าได้/ }));
  await screen.findByText(/ใช้ preset down ที่แก้เพิ่มแล้ว/);
  await user.click(nav("Preset"));
  await screen.findByText("ใช้อยู่ แต่แก้เพิ่มแล้ว");

  await user.click(await button("เก็บที่บังคับอยู่เป็น preset"));
  await user.click(await button("บันทึก"));
  await screen.findByText("ต้องใส่ค่านี้");
  const name = screen.getByRole("textbox", { name: "ชื่อ preset" });
  await user.type(name, "down");
  await screen.findByText("มีชื่อนี้แล้ว");
  await user.clear(name);
  await user.type(name, "เข้าได้หมด");
  await pick(user, "Response ของ add", "201 added");
  await user.click(await button("บันทึก"));
  const card = within(await region("เข้าได้หมด"));
  card.getByText(/200 เข้าได้/);

  await user.click(await button("แก้ เข้าได้หมด"));
  await pick(user, "Response ของ add", "ตาม matcher");
  await pick(user, "Response ของ login", "ตาม matcher");
  await user.click(await button("บันทึก"));
  await card.findByText("ทุก mock ตอบตาม matcher");
  await user.click(await button("ลบ เข้าได้หมด"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ลบ เข้าได้หมด"));
  await user.click(await button("ลบ"));
  await waitFor(() => expect(screen.queryByText("เข้าได้หมด")).toBeNull());
  expect(await read("mockvia.yaml")).toContain("down");
  await user.click(await button("เลิกบังคับทั้งหมด"));
  await waitFor(() => expect(screen.queryByText("ใช้อยู่ แต่แก้เพิ่มแล้ว")).toBeNull());
  await user.click(await button("สร้าง preset"));
  await user.click(await button("ยกเลิก"));
});

test("a project without presets explains them", async () => {
  const path = await folder({ "mockvia.yaml": "name: a\n" });
  const { user } = await openApp({ projects: [path] });
  await user.click(nav("Preset"));
  await screen.findByRole("heading", { name: "ยังไม่มี preset" });
});

test("the data of a store is edited, reset and kept as a seed", async () => {
  const { user, read } = await openShop();
  await user.click(nav("State"));
  await screen.findByText("ใช้โดย add");
  await screen.findByText("1 รายการ");
  const live = "ข้อมูลตอนนี้ของ cart";
  await writeEditor(live, '[{"id":"b"},{"id":"c"}]');
  await user.click(await button("บันทึก"));
  await screen.findByText("2 รายการ");
  await writeEditor(live, '[{"name":"no id"}]');
  await user.click(await button("บันทึก"));
  await screen.findByText("บันทึกไม่ได้");
  await writeEditor(live, '[{"id":12345678901234567890}]');
  await screen.findByText(/มีเลขที่ยาวเกินไป/);
  await user.click(await button("ทิ้งที่แก้ไว้"));
  await user.click(await button("คืนค่าตั้งต้นของ cart"));
  await screen.findByText("1 รายการ");

  await user.click(await button("ค่าตั้งต้น"));
  await writeEditor("ค่าตั้งต้นของ cart", '[{"id":"z"}]');
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("state/cart.json")).toContain('"z"'),
  );
  await user.click(await button("คืนค่าตั้งต้นทั้งหมด"));
  await user.click(await button("ตอนนี้"));
  await waitFor(async () => expect(await textOf(live)).toContain('"z"'));
});

test("stores are created and deleted", async () => {
  const path = await folder({ "mockvia.yaml": "name: a\n" });
  const { user } = await openApp({ projects: [path] });
  await user.click(nav("State"));
  await user.click(await button("สร้าง store"));
  await user.click(await button("สร้าง"));
  await screen.findByText(/ใช้ได้เฉพาะ a-z/);
  await user.type(screen.getByRole("textbox", { name: "ชื่อ" }), "cart{Enter}");
  await screen.findByRole("heading", { name: "cart" });
  await screen.findByText("ยังไม่มี mock ไหนใช้");
  await user.click(await button("ลบ cart"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ลบ cart"));
  await user.click(await button("ลบ"));
  await screen.findByRole("heading", { name: "ยังไม่มี store" });
  await user.click(await button("สร้าง store"));
  await user.click(await button("ยกเลิก"));
});

test("a GraphQL request is listed by operation and becomes a mock", async () => {
  const { user, send, read } = await openServed();
  await user.click(nav("Request log"));
  const query = "query GetUser($id: ID!) { user(id: $id) { id } }";
  await send("/graphql", JSON.stringify({ query, variables: { id: "7" } }));
  await user.click(await button(/query GetUser/));
  await user.type(screen.getByRole("searchbox"), "getuser");
  await screen.findByText("1 request");
  await user.click(await button("สร้าง mock จาก request นี้"));
  const name = await screen.findByRole("textbox", { name: "ชื่อ operation" });
  expect(name).toHaveProperty("value", "GetUser");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/query-get-user.yaml")).toContain("GetUser"),
  );
  await screen.findByRole("heading", { name: "query-get-user" });
  await waitFor(() => expect(screen.queryByText("ยังไม่เคยบันทึก")).toBeNull());

  await send("/graphql", JSON.stringify({ query, variables: { id: "8" } }));
  await user.click(nav("Request log"));
  await screen.findByText("2 request");
  const [latest] = screen.getAllByRole("button", { name: /query GetUser/ });
  await user.click(latest as HTMLElement);
  await user.click(await button("เพิ่มเป็น matcher"));
  await region("ทดสอบ");
  await screen.findByRole("textbox", { name: "Matcher" });
  expect(await textOf("variables ที่ต้องตรง")).toContain('"id": "8"');
});
