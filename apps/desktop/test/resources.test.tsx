// @vitest-environment jsdom
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { mockDraft, mockFile } from "../src/model/draft.js";
import {
  cellText,
  fieldsOf,
  routeRequest,
  withErrorMatcher,
} from "../src/model/resources.js";
import {
  button,
  first,
  folder,
  nav,
  openApp,
  pick,
  region,
  retype,
  writeEditor,
} from "./open-app.js";

const seed = {
  posts: [
    { id: 1, title: "One", author: "ann", views: 1, tags: ["a"], more: true },
    { id: 2, title: "Two", author: "bob" },
  ],
  comments: [{ id: 1, body: "hi", postId: 1 }],
  profile: { name: "ann" },
};

async function openBlog(files: Record<string, string> = {}) {
  const path = await folder({ "mockvia.yaml": "name: blog\n", ...files });
  const app = await openApp({ projects: [path] });
  await screen.findByRole("heading", { name: "Mock server" });
  await app.user.click(nav("Resource"));
  const card = async (name = "db") => within(await region(name));
  return { ...app, path, card };
}

const withSeed = { "resources/db.json": JSON.stringify(seed) };
const table = (name: string) => screen.findByRole("table", { name });

test("creates posts from a file and adds a matcher that answers 400", async () => {
  const other = await folder({ "blog.json": JSON.stringify(seed) });
  const { user, calls, card, path } = await openBlog();
  await screen.findByRole("heading", { name: "สร้าง API จากไฟล์ db.json" });
  await user.click(await button("เลือกไฟล์"));
  const dialog = within(await screen.findByRole("dialog"));
  await user.click(dialog.getByRole("button", { name: "สร้าง" }));
  dialog.getByText("ต้องใส่ค่านี้");
  calls.file = join(other, "blog.json");
  await user.click(dialog.getByRole("button", { name: "เลือกไฟล์" }));
  expect(
    dialog.getByRole<HTMLInputElement>("textbox", { name: "ชื่อ" }).value,
  ).toBe("blog");
  await user.type(dialog.getByRole("textbox", { name: "Path นำหน้า" }), "api");
  dialog.getByText(/ต้องขึ้นต้นด้วย/);
  await retype(
    user,
    dialog.getByRole("textbox", { name: "Path นำหน้า" }),
    "/api",
  );
  await user.click(dialog.getByRole("button", { name: "สร้าง" }));

  await (await card("blog")).findByRole("button", { name: "posts (2)" });
  await user.click(await button("เพิ่ม matcher ให้ POST /api/posts"));
  await screen.findByRole("region", { name: "ทดสอบ" });
  await screen.findByText(/สร้างจาก resource blog/);
  const matcher = within(await region("Matcher"));
  await user.click(matcher.getByRole("tab", { name: "Body" }));
  await user.click(matcher.getByRole("button", { name: "JSON" }));
  await writeEditor("Body ที่ต้องตรง", '{ "title": "" }');
  const panel = within(await region("ทดสอบ"));
  await panel.findByText("201");
  await retype(
    user,
    panel.getByRole("textbox", { name: "Body ของ request" }),
    '{ "title": "" }',
  );
  await panel.findByText("400");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(
      await readFile(join(path, "routes/post-api-posts.yaml"), "utf8"),
    ).toContain("bad-request"),
  );
  await user.click(nav("Resource"));
  const posts = within(await table("Route ของ posts"));
  await posts.findByText("แก้เองแล้ว");
  posts.getByText("1 matcher");

  await user.click(await button("POST /api/posts"));
  await user.click(await first("button", "ลบ"));
  const remove = within(await screen.findByRole("dialog"));
  remove.getByText(/กลับไปตอบจากข้อมูลใน resource blog/);
  await user.click(remove.getByRole("button", { name: "ลบ" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await screen.findByRole("heading", { name: "Mock ทั้งหมด" });
});

test("shows, edits, adds, searches and deletes data", async () => {
  const { user, card } = await openBlog(withSeed);
  const posts = within(await table("ข้อมูลของ posts"));
  posts.getByText("Two");
  posts.getByText('["a"]');
  posts.getByText("และอีก 1 field");
  await user.click(await button("แก้ 2"));
  await writeEditor("รายการ (JSON)", "[]");
  await screen.findByText(/ต้องเป็น JSON object/);
  await writeEditor("รายการ (JSON)", '{ "id": 1, "title": "Same id" }');
  await user.click(await button("บันทึก"));
  await screen.findByText("บันทึกไม่ได้");
  await writeEditor("รายการ (JSON)", '{ "id": 2, "title": "Changed" }');
  await user.click(await button("บันทึก"));
  await screen.findByText("Changed");
  await user.click(await button("เพิ่มรายการ"));
  await user.click(await button("บันทึก"));
  await (await card()).findByRole("button", { name: "posts (3)" });
  await user.type(screen.getByRole("searchbox"), "zzz");
  await screen.findByText("ไม่พบรายการที่ค้นหา");
  await user.clear(screen.getByRole("searchbox"));
  await user.click(await button("ลบ 1"));
  await (await card()).findByRole("button", { name: "posts (2)" });
  await user.click(await button("คืนค่าตั้งต้นของ db"));
  await screen.findByText("Two");
});

test("edits a single resource and makes the data the seed", async () => {
  const { user } = await openBlog(withSeed);
  await user.click(await button("profile (object)"));
  expect(
    within(await table("Route ของ profile")).getAllByRole("row"),
  ).toHaveLength(4);
  await user.click(await button("แก้ข้อมูล"));
  await writeEditor("รายการ (JSON)", '{ "name": "bob" }');
  await user.click(await button("บันทึก"));
  await screen.findByText("bob");
  await user.click(await button("ใช้ข้อมูลตอนนี้เป็นค่าตั้งต้น"));
  await user.click(await button("คืนค่าตั้งต้นของ db"));
  await screen.findByText("bob");
});

test("changes settings, warns about writing back, and tells about presets", async () => {
  const { user, path } = await openBlog({
    ...withSeed,
    "mockvia.yaml": "name: blog\npresets: { p: { get-posts: resource } }\n",
  });
  await user.type(
    await screen.findByRole("textbox", { name: "Path นำหน้า" }),
    "/api{Enter}",
  );
  await screen.findByText(/preset p เคยบังคับ/);
  await button("GET /api/posts");
  await pick(user, "id ของรายการใหม่", "UUID");
  await user.click(await screen.findByRole("checkbox", { name: /เขียนข้อมูล/ }));
  await screen.findByText("การทดสอบจะไม่ได้เริ่มจากข้อมูลเดิมทุกครั้ง");
  expect(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "คืนค่าตั้งต้นของ db",
    }).disabled,
  ).toBe(true);
  await user.click(await button("ลบ db"));
  await user.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "ลบ",
    }),
  );
  await screen.findByRole("heading", { name: "สร้าง API จากไฟล์ db.json" });
  await expect(access(join(path, "resources/db.json"))).rejects.toThrow();
});

test("opens a route in the Test panel, and marks it among the mocks", async () => {
  const { user } = await openBlog(withSeed);
  await user.click(await button("PUT /posts/:id"));
  const panel = within(await region("ทดสอบ"));
  await panel.findByText("200");
  await panel.findByText("จะแก้ 1 ใน store db.posts");
  expect(
    panel.getByRole<HTMLInputElement>("textbox", { name: "URL ที่ทดสอบ" }).value,
  ).toBe("/posts/1");
  await screen.findByText(/ตอบจากข้อมูลใน resource db/);
  expect(screen.queryByRole("textbox", { name: "Status" })).toBeNull();
  await user.click(
    within(await region("Response")).getByRole("tab", { name: "ตั้งค่า" }),
  );
  expect(screen.queryByText(/ยังไม่ได้ใช้ store/)).toBeNull();
  await user.click(nav("Mock ทั้งหมด"));
  expect((await screen.findAllByText("จาก resource db")).length).toBe(16);
});

test("starts from the sample, and shows 50 items at a time", async () => {
  const items = Array.from({ length: 60 }, (_, index) => ({ id: index + 1 }));
  const { user, card } = await openBlog({
    "resources/big.json": JSON.stringify({ rows: items, none: [] }),
  });
  await screen.findByText("แสดง 50 จาก 60 รายการ");
  await user.click(await button("แสดงเพิ่ม"));
  await button("แก้ 60");
  await user.click(await button("none (0)"));
  await screen.findByText("ยังไม่มีรายการ");
  await user.click(await button("เพิ่มรายการ"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("เพิ่ม resource"));
  await user.click(await button("ตัวอย่าง"));
  const create = await button("สร้าง");
  await retype(user, screen.getByRole("textbox", { name: "ชื่อ" }), "big");
  await user.click(create);
  await screen.findByText("มีชื่อนี้แล้ว");
  await retype(user, screen.getByRole("textbox", { name: "ชื่อ" }), "db");
  await user.click(create);
  await (await card()).findByRole("button", { name: "posts (3)" });
});

test("builds a request, an error matcher and the columns of a route", () => {
  expect(routeRequest({ method: "ANY", url: { regex: "x" } }, [])).toEqual({
    method: "GET",
    url: "/",
    headers: [],
    body: "",
  });
  const file = {
    id: "a",
    method: "GET",
    url: "/a",
    default: "resource",
    responses: { resource: { resource: "db", delayMs: 5 } },
  } as const;
  const once = withErrorMatcher(mockDraft(file)).draft;
  const twice = mockFile(withErrorMatcher(once).draft);
  expect(Object.keys(twice.responses)).toEqual(["resource", "server-error"]);
  expect(twice.responses.resource).toEqual(file.responses.resource);
  expect(twice.matchers?.map(({ response }) => response)).toEqual([
    "server-error",
    "server-error",
  ]);
  expect(fieldsOf([{ a: 1 }, { id: 1, b: 2 }])).toEqual(["id", "a", "b"]);
  expect([undefined, "x", { a: 1 }].map(cellText)).toEqual([
    "",
    "x",
    '{"a":1}',
  ]);
});
