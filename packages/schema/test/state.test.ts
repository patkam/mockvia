import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { MockviaError } from "../src/index.js";
import { loadProject } from "../src/project-folder.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "mockvia-"));
});

afterEach(() => rm(folder, { recursive: true, force: true }));

async function load(files: Record<string, string>) {
  for (const [name, text] of Object.entries({
    "mockvia.yaml": "name: x\n",
    ...files,
  })) {
    const file = join(folder, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  return loadProject(folder);
}

async function errorsOf(files: Record<string, string>) {
  const error = await load(files).catch((reason: unknown) => reason);
  if (!(error instanceof MockviaError)) throw new Error("no error");
  return error.diagnostics.map(({ line, message }) => [line, message]);
}

const cart = (rest: string) =>
  `id: cart\nmethod: GET\nurl: /cart\n${rest}responses:\n  ok: {}\n`;

test("a store comes from its seed file or from mockvia.yaml", async () => {
  const { stores } = await load({
    "mockvia.yaml":
      "name: x\nstate:\n  orders: { key: no, limit: 5 }\n  users: {}\n",
    "state/orders.json": '[{ "no": 7 }]',
    "state/cart.json": '[{ "id": "a" }]',
  });
  expect(stores).toEqual([
    { name: "cart", key: "id", limit: 1000, seed: [{ id: "a" }] },
    { name: "orders", key: "no", limit: 5, seed: [{ no: 7 }] },
    { name: "users", key: "id", limit: 1000, seed: [] },
  ]);
});

test("a mock points at a store that exists", async () => {
  expect(
    await errorsOf({
      "routes/cart.yaml": cart("state: cat\n"),
      "state/cart.json": "[]",
    }),
  ).toEqual([
    [
      4,
      'ไม่มี store "cat" หมายถึง "cart" ใช่ไหม ให้สร้างไฟล์ state/cat.json หรือเพิ่มใน state ของ mockvia.yaml',
    ],
  ]);
});

test.each([
  ['[\n  { "id": 1 },\n  { "id": 1 }\n]', 3, '"id" เป็น 1 ซ้ำกับรายการก่อนหน้า'],
  ['[\n  { "name": "a" }\n]', 2, 'รายการที่ 1 ต้องเป็น object ที่มี "id"'],
  ["[\n  5\n]", 2, "รายการที่ 1 ต้องเป็น object"],
  ['{ "id": 1 }', 1, "ต้องเป็นรายการ"],
  ['[\n\t{\n\t\t"name": "a"\n\t}\n]', expect.anything(), "รายการที่ 1"],
  ['[\n  { "id": 1 }\n  { "id": 2 }\n]', 3, "JSON ผิดรูปแบบ"],
  ["[", undefined, "JSON ผิดรูปแบบ"],
])("a wrong seed %j names the line", async (text, line, message) => {
  expect(await errorsOf({ "state/cart.json": text })).toEqual([
    [line, expect.stringContaining(message)],
  ]);
});

test("a seed cannot be larger than the limit", async () => {
  expect(
    await errorsOf({
      "mockvia.yaml": "name: x\nstate:\n  cart: { limit: 1 }\n",
      "state/cart.json": '[{ "id": 1 }, { "id": 2 }]',
    }),
  ).toEqual([[1, expect.stringContaining("มี 2 รายการ เกินที่ตั้งไว้ 1")]]);
});

test("state is used only by a mock that names the store", async () => {
  const errors = await errorsOf({
    "routes/cart.yaml": `id: cart
method: GET
url: /cart
responses:
  ok:
    body: "{{state.cart.count}}"
  add:
    state: { add: "{{body}}" }
matchers:
  - id: empty
    state: { empty: true }
    response: ok
`,
    "routes/other.yaml": `id: other
method: GET
url: /other
state: cart
responses:
  ok: { body: { a: ["{{state.orders[state.cart[params.id].order]}}"] } }
`,
    "state/cart.json": "[]",
  });
  expect(errors).toEqual([
    [8, expect.stringContaining("mock ไม่ได้ผูกกับ store")],
    [11, expect.stringContaining("mock ไม่ได้ผูกกับ store")],
    [6, expect.stringContaining('อ่าน store "cart" ไม่ได้')],
    [
      6,
      expect.stringContaining('อ่าน store "orders" ไม่ได้ mock นี้ใช้ store "cart"'),
    ],
  ]);
});

test.each([
  ["{ }", "ต้องมีหนึ่งอย่างจาก add, update, remove, clear"],
  [
    '{ add: "{{body}}", clear: true }',
    "ต้องมีหนึ่งอย่างจาก add, update, remove, clear",
  ],
  ['{ remove: "{{oops}}" }', 'template ผิด: ไม่รู้จัก "oops"'],
])("explains the state action %s", async (action, message) => {
  expect(
    await errorsOf({
      "routes/cart.yaml": `id: cart\nmethod: GET\nurl: /cart\nstate: cart\nresponses:\n  ok: { state: ${action} }\n`,
      "state/cart.json": "[]",
    }),
  ).toEqual([[6, expect.stringContaining(message)]]);
});

test("a template that is wrong names the line in the body and headers", async () => {
  expect(
    await errorsOf({
      "routes/cart.yaml": `id: cart
method: GET
url: /cart
responses:
  ok:
    headers:
      X-A: "{{nope}}"
    body:
      list:
        - "{{body.name"
`,
    }),
  ).toEqual([
    [7, expect.stringContaining('ไม่รู้จัก "nope"')],
    [10, expect.stringContaining("ขาด }} ปิดท้าย")],
  ]);
});

test("order decides before the file name", async () => {
  const mock = (id: string, order: string) =>
    `id: ${id}\nmethod: GET\nurl: { regex: "/x" }\n${order}responses: {}\n`;
  const { mocks } = await load({
    "routes/a.yaml": mock("a", "order: 2\n"),
    "routes/b.yaml": mock("b", ""),
    "routes/c.yaml": mock("c", "order: -1\n"),
    "routes/d.yaml": mock("d", ""),
  });
  expect(mocks.map(({ id }) => id)).toEqual(["c", "b", "d", "a"]);
});
