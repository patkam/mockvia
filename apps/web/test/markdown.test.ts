import { expect, test } from "vitest";
import { repository } from "../src/addresses.js";
import { root } from "../src/manual.js";
import {
  parseMarkdown,
  slugOf,
  textsOf,
  toHtml,
  webAddress,
} from "../src/markdown.js";

const place = { root, folder: "docs/en", language: "en" } as const;
const html = (text: string) => toHtml(parseMarkdown(text), place);

test.each([
  ["matchers.md", "/en/docs/matchers/"],
  ["matchers.md#combine-conditions", "/en/docs/matchers/#combine-conditions"],
  ["README.md", "/en/docs/"],
  ["../th/install.md", "/docs/install/"],
  [`${repository}/blob/main/docs/th/install.md`, "/docs/install/"],
  ["../images/en/mock.png", "/docs/images/en/mock.png"],
  ["#websocket", "#websocket"],
  ["https://example.com/a.md", "https://example.com/a.md"],
  ["../../README.md#develop", `${repository}/blob/main/README.md#develop`],
  ["../../examples/deploy", `${repository}/tree/main/examples/deploy`],
])("a link to %s becomes %s", (link, address) => {
  expect(webAddress(link, "docs/en")).toBe(address);
});

test("headings get the anchors that GitHub gives them", () => {
  expect(slugOf("ใช้ค่าจาก request")).toBe("ใช้ค่าจาก-request");
  expect(html("## Use `db.json` & more")).toBe(
    '<h2 id="use-dbjson--more">Use <code>db.json</code> &amp; more</h2>\n',
  );
});

test("code is shown as written, with a copy button", () => {
  const shown = html("```sh\nmockvia serve <folder> && echo ok\n```");
  expect(shown).toContain("<span>Terminal</span>");
  expect(shown).toContain('data-copied="Copied"');
  expect(shown).toContain("mockvia serve &lt;folder&gt; &amp;&amp; echo ok");
  expect(html("```\nplain\n```")).toContain("<span></span>");
});

test("tables scroll by themselves, and pictures keep their shape", () => {
  expect(html("| A | B |\n| - | - |\n| `1` | 2 |")).toContain(
    '<div class="wide"><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><code>1</code></td><td>2</td></tr></tbody></table></div>',
  );
  expect(html('![The "mock" page](../images/en/mock.png)')).toContain(
    'alt="The &quot;mock&quot; page" width="2560" height="1640"',
  );
});

test("search reads the words, not the markup", () => {
  const text = textsOf(
    parseMarkdown(
      "One **two**\\\nthree\n\n- [four](a.md)\n- `five`\n\n---\n\n| six | seven |\n| - | - |\n| 8 | 9 |\n\n```\nten\n```",
    ),
  );
  expect(text.replace(/\s+/g, " ").trim()).toBe(
    "One two three four five six seven 8 9 ten",
  );
});
