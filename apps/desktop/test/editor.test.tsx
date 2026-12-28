// @vitest-environment jsdom
import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import {
  JsonEditor,
  templateSource,
} from "../src/components/ui/json-editor.js";
import { orderAt, wireOf } from "../src/features/mocks/wire-editor.js";
import { startI18n } from "../src/i18n/index.js";
import {
  button,
  editorOf,
  first,
  openMock,
  pick,
  region,
  retype,
  textOf,
  writeEditor,
} from "./open-app.js";

beforeEach(() => startI18n("th"));

const result = async () => within(await region("ผล"));
const matcher = async () => within(await region("Matcher"));
const response = async () => within(await region("Response"));

test("wires are made, removed and followed by the test result", async () => {
  const { user, read, container } = await openMock("/login");
  const wires = await region("ลากเส้น");
  expect(container.querySelectorAll(".react-flow__edge")).toHaveLength(3);
  await user.click(await button("ลบเส้นของ guest"));
  await within(wires).findByText("ยังไม่ได้โยงไป response");
  await user.click(await button("ลบเส้นของ Default"));
  await within(wires).findByText(/จะตอบ 404/);
  await (await result()).findByText(/ไม่มี default/);

  const handles = container.querySelectorAll(".react-flow__handle");
  const [, guest, byDefault, ok, failed] = [...handles];
  fireEvent.click(guest as Element);
  fireEvent.click(failed as Element);
  await button("ลบเส้นของ guest");
  fireEvent.click(byDefault as Element);
  fireEvent.click(ok as Element);
  await button("ลบเส้นของ Default");
  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/login.yaml");
    expect(file).toContain("default: ok");
    expect(file).toMatch(/guest: "1".*\n\s+response: failed/);
  });
  expect(wireOf({ source: "default", target: "response:3" } as never)).toEqual({
    matcher: "default",
    response: 3,
  });
  expect(orderAt(-20, 3)).toBe(0);
  expect(orderAt(70, 3)).toBe(1);
  expect(orderAt(900, 3)).toBe(2);
});

test("the test panel fills in a request and shows why others miss", async () => {
  const { user } = await openMock("/login");
  await (await result()).findByText(/ใช้ default ตอบ failed/);
  await (await result()).findAllByText(/ไม่มีใน request/);
  await user.click(await button("เติมให้"));
  await (await result()).findByText(/right ตรง ตอบ ok/);
  expect(await textOf("Body ที่ตอบ")).toContain("hi ann");
  const address = screen.getByRole("textbox", { name: "URL ที่ทดสอบ" });
  await retype(user, address, "/nowhere");
  await (await result()).findByText(/ไม่ตรงกับ mock นี้/);
  await retype(user, address, "/cart/5");
  await (await result()).findByText(/mock add ตอบแทน/);
  await (await result()).findByText(/id = 5/);

  const body = screen.getByRole("textbox", { name: "Body ของ request" });
  await retype(user, body, '{"a":1');
  await screen.findByText("body นี้ไม่ใช่ JSON ที่ถูกต้อง");
  await user.type(body, "}");
  const panel = within(await region("ทดสอบ"));
  await user.click(panel.getByRole("button", { name: "จัดรูปแบบ" }));
  expect((body as HTMLTextAreaElement).value).toBe('{\n  "a": 1\n}');
  await user.click(panel.getByRole("tab", { name: "Headers" }));
  await user.type(panel.getByRole("combobox", { name: "Key แถว 1" }), "X-A");
  await pick(user, "Method ที่ทดสอบ", "GET");
  await user.click(await button("วาง cURL"));
  await user.click(screen.getByRole("textbox", { name: /วางคำสั่ง/ }));
  await user.paste("curl http://a.co/login?guest=1 -X POST");
  await user.click(await button("ใช้"));
  await (await result()).findByText(/guest ตรง ตอบ ok/);
});

test("the list view does what the wires do", async () => {
  const { user, read } = await openMock("/login");
  await user.click(await button("รายการ"));
  await user.click(await button("เลื่อน guest ขึ้น"));
  await pick(user, "guest ตอบด้วย", "401 failed");
  await pick(user, "Default ตอบด้วย", "ยังไม่เลือก");
  await user.click(await button("เลื่อน guest ลง"));
  await user.click(await button("เลื่อน guest ขึ้น"));
  await pick(user, "right ตอบด้วย", "ยังไม่เลือก");
  await screen.findByText("ยังไม่ได้โยงไป response");
  await screen.findByText("ไม่ได้ใช้");
  await user.click(await button("right"));
  await user.click(await button("เติมให้"));
  await user.click(await button("guest"));
  await user.click(await button("เติมให้"));
  await (await result()).findByText(/guest ตรง ตอบ failed/);
  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/login.yaml");
    expect(file.indexOf("id: guest")).toBeLessThan(file.indexOf("id: right"));
    expect(file).not.toContain("default:");
  });
});

test("matcher rows can be turned off, noted, matched by regex and removed", async () => {
  const { user, read } = await openMock("/login");
  const part = await matcher();
  await user.click(part.getByRole("tab", { name: "Params" }));
  const cell = (name: string) => part.getByRole("textbox", { name });
  await user.type(cell("Key แถว 1"), "page");
  await user.type(cell("ค่า แถว 1"), "(");
  const regex = part.getByRole("checkbox", { name: "ค่าของ page เป็น regex" });
  await user.click(regex);
  await part.findByRole("alert");
  await retype(user, cell("ค่า แถว 1"), "\\d+");
  await user.type(cell("คำอธิบาย แถว 1"), "หน้า");
  const choose = async (row: string, item: string) => {
    await user.click(part.getByRole("button", { name: `ตัวเลือกของ ${row}` }));
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };
  await choose("page", "ไม่สนตัวพิมพ์เล็กใหญ่");
  await part.findByText("Aa");
  await choose("page", "สนตัวพิมพ์เล็กใหญ่");
  await user.type(cell("Key แถว 2"), "gone");
  await choose("gone", "ต้องไม่มี");
  await user.type(cell("Key แถว 3"), "any");
  await choose("any", "มีค่าอะไรก็ได้");
  await user.type(cell("Key แถว 4"), "off");
  await user.click(part.getByRole("checkbox", { name: "ใช้ off" }));
  await user.type(cell("Key แถว 5"), "temp");
  await choose("temp", "ต้องตรงกับ regex");
  await choose("temp", "ต้องเท่ากับค่านี้");
  await choose("temp", "ลบ");
  await user.type(cell("Key แถว 5"), "off");
  await screen.findByText("right: มี off มากกว่าหนึ่งแถว");
  await user.clear(cell("Key แถว 5"));
  await user.click(part.getByRole("checkbox", { name: /ห้ามมี param อื่น/ }));

  await user.click(part.getByRole("button", { name: "แก้เป็นข้อความ" }));
  const bulk = part.getByRole("textbox", { name: "Params แบบข้อความ" });
  expect((bulk as HTMLTextAreaElement).value).toContain("page:\\d+");
  await user.type(bulk, "\nq:1");
  await user.click(part.getByRole("button", { name: "แก้เป็นตาราง" }));
  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/login.yaml");
    expect(file).toContain("exactQuery: true");
    expect(file).toContain("หน้า");
    expect(file).toMatch(/page:\s+regex/);
    expect(file).toMatch(/gone:\s+exists: false/);
  });
});

test("the body of a matcher is written as JSON, fields, form or regex", async () => {
  const { user, read } = await openMock("/login");
  const part = await matcher();
  const mode = (name: string) => user.click(part.getByRole("button", { name }));
  await writeEditor("Body ที่ต้องตรง", '{"user":"bob","n":1}');
  await writeEditor("Body ที่ต้องตรง", "{");
  await screen.findByText("right: JSON ใน body ยังไม่ถูก");
  await writeEditor("Body ที่ต้องตรง", '{"id":12345678901234567890}');
  await part.findByText(/มีเลขที่ยาวเกินไป/);
  await writeEditor("Body ที่ต้องตรง", '{"a.b":1}');
  await part.findByText(/a\.b/, { selector: '[role="alert"]' });
  await writeEditor("Body ที่ต้องตรง", '{"user":"bob","n":1}');
  await mode("Fields");
  const names = part.getAllByRole<HTMLInputElement>("textbox", {
    name: /^Key/,
  });
  expect(names.map(({ value }) => value)).toEqual(["user", "n", ""]);
  await user.type(names[2] as HTMLElement, "items[[*].id");
  await user.type(part.getByRole("textbox", { name: "ค่า แถว 3" }), "7");
  await mode("JSON");
  await part.findByText(/ยังถูกใช้อยู่: items\[\*\]\.id/);
  await mode("Form");
  await part.findByText("field ของ x-www-form-urlencoded");
  await mode("Regex");
  const regex = part.getByRole("textbox", { name: "Regex ของ body" });
  await user.type(regex, "(");
  await part.findByRole("alert");
  await retype(user, regex, ".*ann.*");
  await user.click(part.getByRole("checkbox", { name: /ไม่สนตัวพิมพ์/ }));
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login.yaml")).toContain(".*ann.*"),
  );
  await mode("ไม่ดู body");
  await part.findByText("body เป็นอะไรก็ได้");
});

test("matchers are added, renamed, copied and removed", async () => {
  const { user } = await openMock("/login");
  await user.click(await button("เพิ่ม matcher"));
  const id = screen.getByRole("textbox", { name: "Matcher" });
  await retype(user, id, "right");
  await screen.findByText("มีชื่อนี้แล้ว");
  await screen.findByText("มีชื่อ right ซ้ำกัน");
  await retype(user, id, "third");
  const part = await matcher();
  await user.click(part.getByRole("button", { name: "ทำสำเนา" }));
  await screen.findByRole("textbox", { name: "Matcher" });
  await screen.findByText("third-copy");
  await user.click((await matcher()).getByRole("button", { name: "ลบ" }));
  await waitFor(() => expect(screen.queryByText("third-copy")).toBeNull());
  await user.click(await button("Matcher จาก cURL"));
  await user.click(screen.getByRole("textbox", { name: /วางคำสั่ง/ }));
  await user.paste("curl http://a.co/login?from=curl -X POST -H 'X-Shop: th'");
  const dialog = within(await screen.findByRole("dialog"));
  await user.click(dialog.getByRole("button", { name: "เพิ่ม matcher" }));
  await screen.findByText("matcher-4");
});

test("a response is made from a template and edited", async () => {
  const { user, read } = await openMock("/cart/:id");
  await user.click(await button("เพิ่ม response"));
  await user.click(
    await screen.findByRole("menuitem", { name: "Server พัง (500)" }),
  );
  let part = await response();
  part.getByText("server พัง", { selector: "p" });
  const status = part.getByRole("combobox", { name: "Status" });
  await retype(user, status, "99");
  await part.findByText(/200 ถึง 599/);
  await retype(user, status, "503");
  const delay = part.getByRole("textbox", { name: "หน่วงเวลา (ms)" });
  await user.type(delay, "-1");
  await part.findByText(/จำนวนเต็มตั้งแต่ 0/);
  await retype(user, delay, "20");
  const name = part.getByRole("textbox", { name: "ชื่อที่แสดง" });
  await user.type(name, "ล่ม");
  await user.clear(name);
  await user.type(name, "ปิดปรับปรุง");
  await writeEditor("Body ของ response", '{"a": {{nope}} }');
  await part.findByText(/ไม่รู้จัก/);
  await writeEditor("Body ของ response", '{"a": {{body.id | \\"x\\"}} }');

  await user.click(part.getByRole("tab", { name: "Headers" }));
  await user.type(part.getByRole("combobox", { name: "Key แถว 1" }), "X-A");
  await user.type(part.getByRole("textbox", { name: "ค่า แถว 1" }), "1");
  await user.click(part.getByRole("tab", { name: /ตั้งค่า/ }));
  await pick(user, "ทำกับ store cart", "แก้รายการ");
  const key = part.getByRole("textbox", { name: "Key ของรายการ" });
  await user.type(key, "{{{{nope}}");
  await part.findByRole("alert");
  await user.clear(key);
  await user.type(key, "{{{{params.id}}");
  await writeEditor("ข้อมูล", '{"done":true}');
  await user.click(await button("บันทึก"));
  await waitFor(async () => {
    const file = await read("routes/add.yaml");
    expect(file).toContain("status: 503");
    expect(file).toContain("ปิดปรับปรุง");
    expect(file).toContain("{{params.id}}");
    expect(file).toContain("done: true");
  });
  await pick(user, "ทำกับ store cart", "เพิ่มรายการ");
  await pick(user, "ทำให้พัง", "ไม่ตอบเลย (timeout)");
  await part.findByText(/เมื่อ API ไม่ตอบ/);

  await user.click(part.getByRole("button", { name: "ทำสำเนา" }));
  part = await response();
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: "Response" }).value,
    ).toBe("server-error-copy"),
  );
  await retype(
    user,
    screen.getByRole("textbox", { name: "Response" }),
    "renamed",
  );
  await user.click((await response()).getByRole("button", { name: "ลบ" }));
  await (await response()).findByText("สร้างแล้ว", { selector: "p" });
});

test("a response body can be text or nothing", async () => {
  const { user } = await openMock("/cart/:id");
  await writeBody(user, '{"id":"new"}');
  const part = await response();
  await part.findByText("ตอบโดยไม่มี body");
  await user.click(part.getByRole("button", { name: "JSON" }));
  expect(await textOf("Body ของ response")).toBe("{}");
  await user.click(part.getByRole("button", { name: "ข้อความ" }));
  const text = part.getByRole("textbox", { name: "Body ของ response" });
  await retype(user, text, "hi {{now");
  await part.findByRole("alert");
  await user.type(text, "}}!");
  await (await result()).findByText(/^hi \d{4}-.*!$/);
});

test("state conditions need a store", async () => {
  const { user, read } = await openMock("/login");
  let part = await matcher();
  await user.click(part.getByRole("tab", { name: "State" }));
  await part.findByText(/ยังไม่ได้ใช้ store/);
  await pick(user, "Store ที่ใช้", "cart");
  part = await matcher();
  await pick(user, "Store cart", "ต้องมีรายการ");
  await user.type(part.getByRole("textbox", { name: "มี key นี้" }), "a");
  await user.type(part.getByRole("textbox", { name: "ไม่มี key นี้" }), "b");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect(await read("routes/login.yaml")).toMatch(/empty: false/),
  );
});

test("faults and state changes are told before they happen", async () => {
  const { user } = await openMock("/cart/:id");
  await writeBody(user, '{"id":"new"}');
  await (await result()).findByText("จะเพิ่ม new ลง store cart");
  const part = await response();
  await user.click(part.getByRole("tab", { name: /ตั้งค่า/ }));
  await pick(user, "ทำให้พัง", "ตัดการเชื่อมต่อ");
  await (await result()).findByText("ตัดการเชื่อมต่อ");
});

async function writeBody(
  user: Awaited<ReturnType<typeof openMock>>["user"],
  text: string,
) {
  const body = await first("textbox", "Body ของ request");
  await user.clear(body);
  await user.click(body);
  await user.paste(text);
}

test("the JSON editor formats, shortens and pastes neatly", async () => {
  const changes: string[] = [];
  const { rerender } = render(
    <JsonEditor
      label="body"
      value='{"a":1}'
      onChange={(value) => changes.push(value)}
    />,
  );
  const editor = await editorOf("body");
  fireEvent.click(screen.getByRole("button", { name: "จัดรูปแบบ" }));
  expect(changes.at(-1)).toBe('{\n  "a": 1\n}');
  fireEvent.click(screen.getByRole("button", { name: "จัดรูปแบบ" }));
  expect(changes).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "ย่อบรรทัดเดียว" }));
  expect(changes.at(-1)).toBe('{"a":1}');
  fireEvent.keyDown(editor.contentDOM, {
    key: "b",
    ctrlKey: true,
    keyCode: 66,
  });
  expect(changes.at(-1)).toBe('{\n  "a": 1\n}');

  const paste = (text: string) =>
    fireEvent.paste(editor.contentDOM, {
      clipboardData: { getData: () => text },
    });
  editor.dispatch({ selection: { anchor: 0, head: editor.state.doc.length } });
  paste('{"b":[2]}');
  expect(changes.at(-1)).toBe('{\n  "b": [\n    2\n  ]\n}');
  rerender(<JsonEditor label="body" value="" onChange={() => {}} />);
  await screen.findByText("ยังไม่มี JSON");
  expect(editor.state.doc.toString()).toBe("");
  rerender(<JsonEditor label="body" value="{}" />);
  expect(screen.queryByRole("button", { name: "จัดรูปแบบ" })).toBeNull();
  editor.focus();
  paste("[]");
  expect(editor.state.doc.toString()).toBe("{}");
});

test("typing {{ offers names and closes the braces once", () => {
  const complete = templateSource(() => [
    { label: "body.id" },
    { label: "now" },
  ]);
  const at = (text: string) =>
    new CompletionContext(EditorState.create({ doc: text }), text.length, true);
  expect(complete(at('{"a": '))).toBeNull();
  const found = complete(at('"{{bo'));
  expect(found).toMatchObject({ from: 3 });
  const [option] = found?.options ?? [];
  const dispatch = vi.fn();
  const apply = option?.apply as (...args: unknown[]) => void;
  apply({ dispatch }, option, 3, 5);
  expect(dispatch.mock.calls[0]?.[0].changes.insert).toBe("body.id}}");
  const closed = EditorState.create({ doc: '"{{}}"' });
  const inside = complete(new CompletionContext(closed, 3, true));
  const again = inside?.options[0]?.apply as typeof apply;
  again({ dispatch }, option, 3, 3);
  expect(dispatch.mock.calls[1]?.[0].changes.insert).toBe("body.id");
});
