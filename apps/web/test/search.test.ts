import { expect, test } from "vitest";
import { readSearch } from "../src/manual.js";
import { search } from "../src/search.js";

const thai = readSearch("th");

test("Thai words are found without spaces between them", () => {
  const [first] = search(thai, "ติดตั้ง");
  expect(first?.entry).toMatchObject({ page: "install", heading: "" });
});

test("every word has to be there, and an empty search finds nothing", () => {
  expect(search(thai, "websocket ไม่มีคำนี้แน่")).toEqual([]);
  expect(search(thai, "  ")).toEqual([]);
});

test("an excerpt shows the word and never starts with a loose vowel or tone", () => {
  const entry = { page: "a", title: "A", heading: "", anchor: "" };
  const text = `${"ก".repeat(20)}${"ที่".repeat(20)} target ${"ข".repeat(90)}`;
  for (let cut = 0; cut < 3; cut += 1) {
    const [result] = search([{ ...entry, text: text.slice(cut) }], "target");
    expect(result?.excerpt).toContain("target");
    expect(result?.excerpt).toMatch(/^…\P{M}/u);
    expect(result?.excerpt.endsWith("…")).toBe(true);
  }
});
