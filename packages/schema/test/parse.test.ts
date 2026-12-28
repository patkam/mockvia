import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import {
  formatDiagnostic,
  MockviaError,
  parseMock,
  parseProject,
} from "../src/index.js";

const example = await readFile(
  new URL(
    "../../../examples/shop-demo/routes/users-search.yaml",
    import.meta.url,
  ),
  "utf8",
);

function errorsOf(action: () => unknown): string[] {
  try {
    action();
  } catch (error) {
    if (error instanceof MockviaError) {
      return error.diagnostics.map(formatDiagnostic);
    }
    throw error;
  }
  return [];
}

const mockErrors = (text: string) => errorsOf(() => parseMock("m.yaml", text));
const projectErrors = (text: string) =>
  errorsOf(() => parseProject("mockvia.yaml", text));

const head = "id: m\nmethod: GET\n";
const withUrl = (url: string) => `${head}url: ${url}\nresponses: {}\n`;
const withResponse = (response: string) =>
  `${head}url: /m\nresponses:\n  ok: ${response}\n`;
const withMatcher = (matcher: string) =>
  `${withResponse("{ status: 200 }")}matchers:\n  - ${matcher}\n`;

test("reads the users-search mock of the SRS", () => {
  const { mock, warnings } = parseMock("users-search.yaml", example);
  expect(warnings).toEqual([]);
  expect(Object.keys(mock.responses)).toEqual([
    "vip",
    "a",
    "b",
    "c",
    "not-found",
  ]);
  expect(mock.matchers?.map(({ id, response }) => [id, response])).toEqual([
    ["name-and-vip", "vip"],
    ["name-and-age", "a"],
    ["name-only", "a"],
    ["body-xxx", "b"],
    ["body-y", "c"],
  ]);
});

test("a wire to a response that is not in the mock names the line and the fix", () => {
  const text = example.replace(/^ {2}vip: .*\n/m, "");
  expect(mockErrors(text)).toEqual([
    'm.yaml:15:15 ไม่มี response "vip" ใน mock "users-search" ที่มีคือ a, b, c, not-found ให้เพิ่ม response นี้หรือแก้ชื่อให้ตรง',
  ]);
});

test("a wrong default suggests the closest response", () => {
  expect(
    mockErrors(example.replace("default: not-found", "default: notfound")),
  ).toEqual([
    'm.yaml:5:10 ไม่มี response "notfound" ใน mock "users-search" ที่มีคือ vip, a, b, c, not-found หมายถึง "not-found" ใช่ไหม ให้เพิ่ม response นี้หรือแก้ชื่อให้ตรง',
  ]);
});

test("names inherited by every object are not responses", () => {
  expect(mockErrors(`${withUrl("/m")}default: constructor\n`)).toEqual([
    'm.yaml:5:10 ไม่มี response "constructor" ใน mock "m" ซึ่งยังไม่มี response เลย ให้เพิ่ม response นี้หรือแก้ชื่อให้ตรง',
  ]);
});

test.each([
  ["/orders/:id/items/:item"],
  ["/files/*"],
  ["/"],
  ["/สินค้า"],
  ['{ regex: "^/orders/\\\\d+$", ignoreCase: true }'],
])("accepts the url %s", (url) => {
  expect(mockErrors(withUrl(url))).toEqual([]);
});

test.each([
  ["https://a.example/x", "path ต้องขึ้นต้นด้วย / เช่น /orders/:id"],
  ["/x?a=1", "ใส่ได้เฉพาะ path ส่วน query ให้ใส่ใน matchers ช่อง query"],
  ["/a/*/b", "ใช้ * ได้เฉพาะท้าย path เช่น /files/*"],
  ["/a/b*", "* ต้องอยู่ลำพังหลัง / เช่น /files/*"],
  ["/a/:1", 'ชื่อ param ":1" ใช้ไม่ได้ ต้องเป็นตัวอักษรอังกฤษ ตัวเลข หรือ _ เช่น :id'],
  ["/:id/:id", 'มี param ":id" ซ้ำกันใน path'],
  ["5", 'ต้องเป็น path เช่น /orders/:id หรือ { regex: "^/orders/\\\\d+$" }'],
])("explains the url %s", (url, message) => {
  expect(mockErrors(withUrl(url))).toEqual([`m.yaml:3:6 "url" ${message}`]);
});

test.each([
  ["(a", "regex ผิด: missing closing ) ตรง (a"],
  ["a\\", "regex ผิด: trailing backslash at end of expression"],
  [
    "(?=a)b",
    "ใช้ lookahead และ lookbehind ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน",
  ],
  [
    "(?<!a)b",
    "ใช้ lookahead และ lookbehind ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน",
  ],
  [
    "(a)\\1",
    "ใช้ backreference \\1 ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน",
  ],
])("explains the regex %s wherever it is", (regex, message) => {
  const written = `{ regex: ${JSON.stringify(regex)} }`;
  for (const text of [
    withUrl(written),
    withMatcher(`{ id: x, response: ok, body: ${written} }`),
    withMatcher(`{ id: x, response: ok, query: { q: ${written} } }`),
    withMatcher(`{ id: x, response: ok, body: { fields: { q: ${written} } } }`),
  ]) {
    expect(mockErrors(text)).toEqual([
      expect.stringMatching(/^m\.yaml:\d+:\d+ "regex" /),
    ]);
    expect(mockErrors(text)[0]).toContain(message);
  }
});

test.each([
  ["{ status: 99 }", '"status" ต้องไม่น้อยกว่า 200'],
  ["{ status: 600 }", '"status" ต้องไม่เกิน 599'],
  ["{ status: ok }", '"status" ต้องเป็นตัวเลข'],
  ["{ delayMs: 1.5 }", '"delayMs" ต้องเป็นจำนวนเต็ม'],
  ["{ fault: slow }", '"fault" ต้องเป็น timeout, reset, empty'],
  ["{ label: { th: '' } }", '"th" ต้องไม่ว่าง'],
  ["{ body: .nan }", '"body" ค่านี้ใช้ไม่ได้'],
  [
    "{ headers: { X-Name: สวัสดี } }",
    '"X-Name" ค่าของ header ใช้ภาษาไทยหรือขึ้นบรรทัดใหม่ไม่ได้',
  ],
  [
    "{ headers: { X-Count: 5 } }",
    '"X-Count" ต้องเป็นข้อความหรือรายการข้อความ ตัวเลขให้ครอบด้วย "..."',
  ],
  ['{ headers: { "a b": x } }', '"a b" ชื่อ header ใช้ไม่ได้ เช่น X-Request-Id'],
  ["{ stauts: 200 }", 'field "stauts" ไม่รู้จัก หมายถึง "status" ใช่ไหม'],
  ["{ method: GET }", 'field "method" ใช้ตรงนี้ไม่ได้'],
  ["[]", '"ok" ต้องเป็นชุดของ field'],
])("explains the response %s", (response, message) => {
  const errors = mockErrors(withResponse(response));
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/^m\.yaml:5:\d+ /);
  expect(errors[0]).toContain(message);
});

test("a response keeps text, JSON and repeated headers as written", () => {
  const { mock } = parseMock(
    "m.yaml",
    withResponse(
      "{ headers: { Set-Cookie: [a=1, b=2] }, body: [1, null, { a: true }] }",
    ),
  );
  expect(mock.responses.ok).toEqual({
    headers: { "Set-Cookie": ["a=1", "b=2"] },
    body: [1, null, { a: true }],
  });
});

test.each([
  [
    "{ id: x, response: ok, body: { feilds: { a: 1 } } }",
    ['field "feilds" ไม่รู้จัก หมายถึง "fields" ใช่ไหม'],
  ],
  ["{ id: x, response: ok, body: {} }", ['ต้องมี field "fields"']],
  [
    "{ id: x, response: ok, body: { fields: {} } }",
    ['"fields" ต้องมีอย่างน้อยหนึ่ง field'],
  ],
  ["{ id: x, response: ok, body: hello }", ['"body" ต้องมี fields หรือ regex']],
  [
    "{ id: x, response: ok, body: { fields: { a..b: 1 } } }",
    ['"a..b" path ของ field ผิด ตัวอย่างที่ใช้ได้ user.name, items[0].id'],
  ],
  [
    "{ id: x, response: ok, query: { a: [1] } }",
    ['"a" ต้องเป็นค่าเดียว, { regex: "..." }, { exists: true } หรือ { not: ... }'],
  ],
  [
    "{ id: x, response: 404 }",
    ['"response" ต้องเป็นข้อความ ใส่เครื่องหมายคำพูดครอบ เช่น "404"'],
  ],
  ["{ response: ok, query: { a: 1 } }", ['ต้องมี field "id"']],
])("explains the matcher %s", (matcher, messages) => {
  expect(
    mockErrors(withMatcher(matcher)).map((error) =>
      error.replace(/^m\.yaml:7:\d+ /, ""),
    ),
  ).toEqual(messages);
});

test.each([
  "name",
  "user.address.city",
  "items[0].id",
  "items[*].id",
  "[0].id",
])("accepts the body field %s", (path) => {
  const matcher = `{ id: x, response: ok, body: { fields: { "${path}": 18 } } }`;
  expect(mockErrors(withMatcher(matcher))).toEqual([]);
});

test("matcher ids are unique in a mock", () => {
  const text = `${withMatcher("{ id: x, response: ok, query: { a: 1 } }")}  - { id: x, response: ok, query: { a: 2 } }\n`;
  expect(mockErrors(text)).toEqual([
    'm.yaml:8:11 มี matcher "x" แล้วใน mock นี้ ให้เปลี่ยนชื่อ',
  ]);
});

test("matchers that can never answer are saved with a warning", () => {
  const { warnings } = parseMock(
    "m.yaml",
    `${withMatcher("{ id: loose, query: { a: 1 } }")}  - { id: bare, response: ok }\n`,
  );
  expect(warnings.map(formatDiagnostic)).toEqual([
    'm.yaml:7:5 matcher "loose" ยังไม่โยงไป response จึงไม่ถูกใช้ ให้ใส่ response',
    'm.yaml:8:5 matcher "bare" ไม่มีเงื่อนไข จึงไม่ถูกใช้ ให้ใส่ query หรือ body',
  ]);
});

test.each([
  ["id: Bad_Id", "ใช้ได้เฉพาะ a-z, 0-9 และ - คั่นระหว่างคำ เช่น not-found"],
  ["id: con", "ใช้ชื่อนี้ไม่ได้ เพราะ Windows ห้ามใช้เป็นชื่อไฟล์"],
])("explains the mock %s", (id, message) => {
  expect(mockErrors(withUrl("/m").replace("id: m", id))).toEqual([
    `m.yaml:1:5 "id" ${message}`,
  ]);
});

test("the method is one that Mockvia answers", () => {
  expect(mockErrors(withUrl("/m").replace("GET", "get"))).toEqual([
    'm.yaml:2:9 "method" ต้องเป็น GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS, ANY',
  ]);
});

test.each([
  ["id: a\nid: b\n", "m.yaml:2:1 มี key นี้ซ้ำในชุดเดียวกัน ให้ลบหรือเปลี่ยนชื่อ"],
  ["a:\n\tb: 1\n", "m.yaml:2:1 ย่อหน้าด้วย tab ไม่ได้ ให้ใช้ช่องว่าง"],
  ["a: *b\n", "YAML ผิดรูปแบบ: "],
  ["a: [\n", "YAML ผิดรูปแบบ: "],
  ["", "m.yaml:1:1 ต้องเป็นชุดของ field"],
])("explains the YAML %j", (text, message) => {
  expect(mockErrors(text)[0]).toContain(message);
});

test("a file from a newer Mockvia asks for an update", () => {
  expect(mockErrors("schemaVersion: 3\nnew: thing\n")).toEqual([
    "m.yaml:1:16 ไฟล์นี้ใช้รูปแบบเวอร์ชัน 3 แต่ Mockvia ตัวนี้รองรับถึง 2 ให้อัปเดต Mockvia",
  ]);
});

test("reads the project of the plan, without the defaults", () => {
  const text =
    "name: shop\nproxy:\n  target: https://api.example.com\npresets:\n  ระบบล่ม:\n    post-orders: error-500\n";
  expect(parseProject("mockvia.yaml", text).project).toEqual({
    name: "shop",
    proxy: { target: "https://api.example.com" },
    presets: { ระบบล่ม: { "post-orders": "error-500" } },
  });
});

test.each([
  ["name: x\nport: 70000\n", '2:7 "port" ต้องไม่เกิน 65535'],
  [
    "name: x\nport: 4100\n",
    "2:7 port และ controlPort เป็น 4100 เหมือนกัน ให้เปลี่ยนตัวใดตัวหนึ่ง",
  ],
  [
    "name: x\ncontrolPort: 4000\n",
    "2:14 port และ controlPort เป็น 4000 เหมือนกัน ให้เปลี่ยนตัวใดตัวหนึ่ง",
  ],
  [
    "name: x\nproxy: { target: ftp://a }\n",
    '2:18 "target" ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://',
  ],
  ["port: 1\n", '1:1 ต้องมี field "name"'],
  ["nmae: x\n", '1:1 field "nmae" ไม่รู้จัก หมายถึง "name" ใช่ไหม'],
])("explains the project %j", (text, message) => {
  expect(projectErrors(text)).toEqual([`mockvia.yaml:${message}`]);
});
