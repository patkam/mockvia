// @vitest-environment jsdom
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  button,
  first,
  nav,
  openShop,
  pick,
  region,
  retype,
  writeEditor,
} from "./open-app.js";

const schema = (fields: string) =>
  `type Query { user(id: ID!): User } type Mutation { addUser(name: String!): User } type User { ${fields} }`;

const field = (name: string | RegExp) => screen.findByRole("textbox", { name });

test("a schema is imported at a chosen URL and used to find old mocks", async () => {
  const { user, calls, path, read, write } = await openShop();
  await write("shop.graphql", schema("id: ID! name: String"));
  calls.file = join(path, "shop.graphql");
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("นำเข้าจากไฟล์"));
  await user.click(await button("เลือกไฟล์"));
  await screen.findByText("พบ 2 endpoint");
  const url = await field("URL ที่รับ GraphQL");
  await retype(user, url, "api");
  await user.tab();
  await screen.findByText(/ต้องขึ้นต้นด้วย \//);
  await retype(user, url, "/api");
  await user.tab();
  await screen.findByLabelText("เลือก query { user } /api");
  await user.click(await button("นำเข้า 2 endpoint"));
  await user.click(await button("ใช้ไฟล์นี้ตรวจ mock เก่า"));
  await screen.findByText("ตั้งไฟล์นี้ไว้ตรวจ mock เก่าแล้ว");
  expect(await read("mockvia.yaml")).toContain("graphql: shop.graphql");

  await write("shop.graphql", schema("id: ID!"));
  await user.click(nav("ตรวจ mock เก่า"));
  await user.click(await button("เทียบกับ GraphQL schema"));
  const card = within(await region("query { user } /api"));
  await card.findByRole("table", { name: "ok GraphQL schema" });
  await user.click(card.getByRole("button", { name: "Request ตัวอย่าง" }));
  await screen.findByText(/ของ GraphQL ให้ใส่ body เป็น/);
  expect(screen.queryByLabelText(/ไป API จริงได้/)).toBeNull();
  await user.click(await button("ยกเลิก"));
  await user.click(card.getByRole("button", { name: "ใช้ตัวอย่างจาก schema" }));
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/query-user.yaml")).not.toContain("name: string"),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  await user.click(nav("ตั้งค่า"));
  calls.file = undefined;
  await user.click(await button("เลือกไฟล์ GraphQL schema"));
  expect(await field("GraphQL schema")).toHaveProperty("value", "shop.graphql");
});

test("a mock answers one operation by its variables, and the test shows it", async () => {
  const { user, read } = await openShop();
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("GraphQL mock ใหม่"));
  await user.type(await field("ชื่อ operation"), "Get-User");
  await screen.findByText("ต้องเป็นชื่อใน GraphQL เช่น GetUser");
  await retype(user, await field("ชื่อ operation"), "GetUser");
  await pick(user, "ชนิด", "Query หรือ mutation");
  await pick(user, "ชนิด", "Query");
  await writeEditor("Body ของ response", '{"data":{"user":{"id":"1"}}}');

  await user.click(await button("เพิ่ม response"));
  await user.click(
    await screen.findByRole("menuitem", { name: "ยังไม่เข้าสู่ระบบ (200)" }),
  );
  await user.click(await button("เพิ่ม matcher"));
  await user.click(await first("button", "JSON"));
  await writeEditor("variables ที่ต้องตรง", '{"id":"7"}');
  await user.click(await button("เพิ่มกลุ่ม"));
  await user.type(await screen.findByPlaceholderText("Key"), "x");
  await user.click(await button("ลบกลุ่ม 1"));

  await user.click(await button("รายการ"));
  await pick(user, "matcher-1 ตอบด้วย", "200 unauthenticated");

  const panel = within(await region("ทดสอบ"));
  const query = await panel.findByRole<HTMLTextAreaElement>("textbox", {
    name: "Query",
  });
  await waitFor(() => expect(query.value).toContain("query GetUser"));
  const variables = panel.getByRole("textbox", { name: "Variables (JSON)" });
  await retype(user, variables, '{"id":');
  await panel.findByText("variables ต้องเป็น JSON object");
  await retype(user, variables, '{"id":"7"}');
  await panel.findByText("matcher-1");
  await retype(user, query, "query GetUser {");
  await panel.findByText("query นี้ไม่ถูกต้องตาม GraphQL");
  await retype(user, query, "query GetUser { user { id } }");
  await user.click(panel.getByRole("button", { name: "เก็บเป็น query ตัวอย่าง" }));
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/query-get-user.yaml")).toContain("variables.id"),
  );
  const saved = await read("routes/query-get-user.yaml");
  expect(saved).toContain("UNAUTHENTICATED");
  expect(saved).toContain("query GetUser { user { id } }");

  await user.click(await first("button", "ทำสำเนา"));
  await screen.findByText(/มี URL และ operation เดียวกัน/);
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("REST"));
  expect(screen.queryByRole("button", { name: "query GetUser" })).toBeNull();
  await user.click(await button("GraphQL"));
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: "query GetUser" }),
    ).toHaveLength(2),
  );
  expect(screen.queryByRole("button", { name: "/login" })).toBeNull();
});
