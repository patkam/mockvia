// @vitest-environment jsdom
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  button,
  first,
  nav,
  openShop,
  region,
  retype,
  textOf,
} from "./open-app.js";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const undo of cleanups.splice(0)) undo();
});

const name = { type: "string", example: "Ann" };
const age = { type: "integer", example: 20 };

const api = (properties: object, required: string[] = [], more: object = {}) =>
  JSON.stringify({
    openapi: "3.0.3",
    info: { title: "Shop API", version: "1" },
    servers: [{ url: "/v1" }],
    paths: {
      "/login": { post: { responses: { 200: { description: "In" } } } },
      "/user": {
        get: {
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: { type: "object", required, properties },
                },
              },
            },
          },
        },
      },
      ...more,
    },
  });

const userYaml =
  "id: user\nmethod: GET\nurl: /user\ndefault: ok\nresponses: { ok: { body: { name: Bob } } }\n";

async function startApi(body: unknown) {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(body));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { target: `http://127.0.0.1:${port}`, asked };
}

const side = async (label: string) => within(await region(label));

test("an OpenAPI file is previewed, imported and kept for later checks", async () => {
  const { user, calls, path, read, write } = await openShop();
  const pdf = { get: { responses: { 200: { content: { "a/pdf": {} } } } } };
  await write(
    "api.json",
    api({ name }, [], { "/pdf": pdf, "/t": { trace: {} } }),
  );
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("นำเข้าจากไฟล์"));

  await user.click(await button("เลือกไฟล์"));
  expect(screen.queryByText("Shop API")).toBeNull();
  calls.file = join(path, "api.json");
  await user.click(await button("เลือกไฟล์"));
  await screen.findByRole("heading", { name: "Shop API" });
  await screen.findByText("พบ 3 endpoint");
  screen.getByText("นำเข้าไม่ครบ 1 จุด");
  screen.getByText(/ไม่มี example จึงยังไม่มี body/);
  await user.click(screen.getByLabelText("ใส่ /v1 นำหน้าทุก URL"));
  await screen.findByText("มีอยู่แล้ว 1 endpoint");
  const login = () =>
    screen.getByLabelText<HTMLInputElement>("เลือก POST /login");
  expect(login().checked).toBe(false);
  await user.click(await button("เขียนทับ"));
  expect(login().checked).toBe(true);
  await user.click(await button("ข้าม"));
  expect(login().checked).toBe(false);
  await user.click(await button("ไม่เลือกเลย"));
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "นำเข้า 0 endpoint" })
      .disabled,
  ).toBe(true);
  await user.click(await button("เลือกทั้งหมด"));
  await user.click(screen.getByLabelText("เลือก GET /user"));
  await user.click(await button("นำเข้า 2 endpoint"));

  await screen.findByText("นำเข้าเสร็จแล้ว");
  screen.getByText("เพิ่มใหม่ 1 mock");
  screen.getByText("เขียนทับ 1 mock");
  screen.getByText("ข้าม 1 endpoint เพราะไม่ได้เลือก");
  screen.getByText("มีข้อควรรู้ 1 endpoint");
  screen.getByText(/preset down เคยบังคับ/);
  expect(await read("routes/login.yaml")).not.toContain("guest");
  await user.click(await button("ใช้ไฟล์นี้ตรวจ mock เก่า"));
  await screen.findByText("ตั้งไฟล์นี้ไว้ตรวจ mock เก่าแล้ว");
  expect(await read("mockvia.yaml")).toContain("openapi: api.json");
  await user.click(await button("ดู mock ทั้งหมด"));
  await button("/pdf");
});

test("a file that is already imported adds nothing, and a bad one is explained", async () => {
  const { user, write } = await openShop();
  await write("api.json", api({ name }));
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("นำเข้าจากไฟล์"));
  const source = screen.getByRole("textbox", { name: "ไฟล์หรือ URL" });
  await user.type(source, "api.json{Enter}");
  await user.click(await button("นำเข้า 2 endpoint"));
  await screen.findByText("นำเข้าเสร็จแล้ว");
  await user.click(await button("อ่านไฟล์"));
  await screen.findByText("มีอยู่แล้ว 2 endpoint");
  await user.click(screen.getByLabelText("เลือก GET /v1/user"));
  await user.click(await button("นำเข้า 1 endpoint"));
  await screen.findByText("ข้าม 1 endpoint เพราะมีอยู่แล้ว");

  await retype(user, source, "none.json");
  await user.keyboard("{Enter}");
  await screen.findByText("อ่านไฟล์นี้ไม่ได้");
  await write(
    "empty.json",
    JSON.stringify({ openapi: "3.0.0", info: {}, paths: {} }),
  );
  await retype(user, source, "empty.json");
  await user.keyboard("{Enter}");
  await screen.findByText("ไม่มี endpoint ที่นำเข้าได้ในไฟล์นี้");
  await user.click(await button("กลับไปที่ mock ทั้งหมด"));
  await button("/v1/user");
});

test("a HAR file is narrowed to a host and a path, and its ids are joined", async () => {
  const { user, write, read } = await openShop();
  const sent = (url: string, mimeType = "application/json") => ({
    request: { method: "GET", url },
    response: { status: 200, content: { mimeType, text: "{}" } },
  });
  const entries = [
    sent("https://a.test/api/things/1"),
    sent("https://a.test/api/things/2"),
    sent("https://a.test/health"),
    sent("https://b.test/hit"),
    sent("https://a.test/", "text/html"),
  ];
  await write("shop.har", JSON.stringify({ log: { entries } }));
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("นำเข้าจากไฟล์"));
  const source = screen.getByRole("textbox", { name: "ไฟล์หรือ URL" });
  await user.type(source, "shop.har{Enter}");
  await screen.findByText("พบ 4 endpoint");
  screen.getByText(/ข้าม 1 request ที่เป็นไฟล์ของหน้าเว็บ/);
  await user.click(screen.getByLabelText("b.test (1)"));
  await screen.findByText("พบ 3 endpoint");
  const paths = screen.getByRole("textbox", { name: "นำเข้าเฉพาะ path" });
  await user.type(paths, "/api{Enter}");
  await screen.findByText("พบ 2 endpoint");
  await user.click(screen.getByLabelText(/รวม path ที่ต่างกันแค่ id/));
  await screen.findByText("พบ 1 endpoint");
  await user.click(screen.getByLabelText("b.test (1)"));
  await waitFor(() =>
    expect(screen.getByLabelText<HTMLInputElement>("b.test (1)").checked).toBe(
      true,
    ),
  );
  await user.click(await button("นำเข้า 1 endpoint"));
  await screen.findByText("นำเข้าเสร็จแล้ว");
  expect(screen.queryByText("ใช้ไฟล์นี้ตรวจ mock เก่า")).toBeNull();
  expect(await read("routes/get-api-things-id.yaml")).toContain(
    "/api/things/:id",
  );
});

test("a mock that differs from OpenAPI gets a badge and is fixed", async () => {
  const { user, read, write, calls } = await openShop();
  await write("routes/user.yaml", userYaml);
  await write(
    "api.json",
    api({ name, age }, ["age"], { "/cart/{id}": { post: {} } }),
  );
  await user.click(nav("ตรวจ mock เก่า"));
  await screen.findByRole("heading", { name: "ยังไม่เคยตรวจ" });
  await user.click(
    (await side("เทียบกับ OpenAPI")).getByRole("button", { name: "ตั้งค่า" }),
  );
  const field = await screen.findByRole("textbox", { name: "ไฟล์ OpenAPI" });
  await user.type(field, "https://a:b@c.d{Enter}");
  await screen.findByText(/ต้องเป็นไฟล์ หรือ URL/);
  await user.clear(field);
  await user.keyboard("{Enter}");
  await user.click(await button("เลือกไฟล์ OpenAPI"));
  calls.file = "api.json";
  await user.click(await button("เลือกไฟล์ OpenAPI"));
  await waitFor(async () =>
    expect(await read("mockvia.yaml")).toContain("openapi: api.json"),
  );

  await user.click(nav("ตรวจ mock เก่า"));
  await user.click(await button("เทียบกับ OpenAPI"));
  const mock = async () => within(await region("GET /user"));
  const row = (await (await mock()).findByText("age")).closest("tr");
  expect(row?.textContent).toBe("age ไม่มีnumber");

  await user.click(nav("Mock ทั้งหมด"));
  expect(await screen.findAllByText("เก่าแล้ว")).toHaveLength(1);
  await user.click(await button("/user"));
  await screen.findByText(/ไม่ตรงกับ OpenAPI ตรวจเมื่อ/);
  await user.click(await button("ดูความต่าง"));
  await screen.findByText("ดูเฉพาะ user");

  await user.click(await button("ใช้ตัวอย่างจาก OpenAPI"));
  await waitFor(async () =>
    expect(JSON.parse(await textOf("หลังบันทึก"))).toEqual({
      name: "Ann",
      age: 20,
    }),
  );
  await user.click(await button("ยกเลิก"));
  await user.click(await button("เพิ่ม field ที่ขาด"));
  await waitFor(async () =>
    expect(JSON.parse(await textOf("หลังบันทึก"))).toEqual({
      name: "Bob",
      age: 20,
    }),
  );
  expect(JSON.parse(await textOf("ตอนนี้"))).toEqual({ name: "Bob" });
  await user.click(await button("บันทึก"));
  await waitFor(async () => (await mock()).getByText("ตรง"));
  expect(await read("routes/user.yaml")).toMatch(/name: Bob.*age: 20/s);
  await user.click(await button("ดูทุก mock"));
  await user.click(await button(/^ตรวจไม่ได้/));
  await user.click(await button(/^ทั้งหมด/));
  await user.click((await mock()).getByRole("button", { name: "เปิด mock" }));
  await region("ทดสอบ");
  expect(screen.queryByText("เก่าแล้ว")).toBeNull();
  await user.click(await button("เทียบกับ spec หรือ API จริง"));
  await screen.findByText("ดูเฉพาะ user");
});

test("the real API is asked with a sample, and only with GET until allowed", async () => {
  const { user, read, write } = await openShop();
  const { target, asked } = await startApi({ message: "x", token: "abc" });
  await write("mockvia.yaml", `name: shop\nproxy: { target: "${target}" }\n`);
  await user.click(nav("ตรวจ mock เก่า"));
  await user.click(await button("เทียบกับ API จริง"));
  await user.click(await button(/^ตรวจไม่ได้ 3/));
  expect(asked).toEqual([]);

  const login = async () => within(await region("POST /login"));
  expect((await login()).getAllByText(/ไม่ได้ส่ง POST ไป API จริง/)).toHaveLength(
    2,
  );
  await user.click(
    (await login()).getByRole("button", { name: "Request ตัวอย่าง" }),
  );
  await user.click(await screen.findByLabelText("ส่ง POST ไป API จริงได้"));
  const main = within(screen.getByRole("group", { name: "ทั้ง mock" }));
  await user.type(main.getByLabelText("URL"), "login");
  await screen.findByText(/ต้องเป็น path เช่น/);
  await retype(user, main.getByLabelText("URL"), "/login?a=1");
  const guest = within(screen.getByRole("group", { name: "Matcher guest" }));
  await user.type(guest.getByLabelText("Body (JSON)"), "1");
  await screen.findByText("ต้องเป็น JSON object หรือ array");
  await retype(user, guest.getByLabelText("Body (JSON)"), '{"b":2}');
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login.yaml")).toMatch(/send: true/),
  );

  await user.click(await button("เทียบกับ API จริง"));
  await user.click(await button(/^ไม่ตรง 1/));
  expect(asked).toHaveLength(3);
  await user.click(
    await (await login()).findByRole("button", { name: "ใช้ response จริง" }),
  );
  await screen.findByText(/พบค่าลับและแทนด้วย \*\*\* แล้ว: token/);
  expect(await textOf("หลังบันทึก")).toContain('"***"');
  await user.click(screen.getByLabelText("แทนค่าลับด้วย ***"));
  await screen.findByText(/จะบันทึกค่าลับลงไฟล์: token/);

  await user.click(await button("ยกเลิก"));
  await user.click(nav("Mock ทั้งหมด"));
  await user.click(await button("/login"));
  await user.click(await first("button", "ทำสำเนา"));
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login-copy.yaml")).toMatch(/send: true/),
  );
});
