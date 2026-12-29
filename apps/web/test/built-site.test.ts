import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { repository } from "../src/addresses.js";
import { languages, messages } from "../src/language.js";
import { readOverview, root } from "../src/manual.js";
import release from "../src/release.json" with { type: "json" };
import { readSite } from "../src/render.js";

const origin = "https://example.com";
const site = readSite(origin);
const htmlOf = new Map([...site.pages].map(([path, html]) => [path, html()]));
const pages = [...htmlOf];
const publicFiles = join(import.meta.dirname, "../public");
const found = (html: string, pattern: RegExp) =>
  [...html.matchAll(pattern)].map(([, value = ""]) =>
    value.replaceAll("&amp;", "&"),
  );

test("every file in docs has a page in both languages", () => {
  for (const language of languages) {
    const files = readdirSync(join(root, "docs", language))
      .map((file) => file.replace(/\.md$/, ""))
      .filter((name) => name !== "README");
    const listed = readOverview(language).menu.flatMap(({ links }) =>
      links.map(({ name }) => name),
    );
    expect(listed.toSorted()).toEqual(files.toSorted());
    const start = language === "th" ? "" : "/en";
    for (const path of ["/", "/docs/", "/download/", "/changelog/"]) {
      expect(htmlOf.has(`${start}${path}`)).toBe(true);
    }
    for (const name of files) {
      expect(htmlOf.has(`${start}/docs/${name}/`)).toBe(true);
    }
  }
});

test("every page of the manual has a description", () => {
  for (const language of languages) {
    for (const { links } of readOverview(language).menu) {
      for (const { name, description } of links) {
        expect(description, name).not.toBe("");
      }
    }
  }
});

test.each(pages)(
  "every link and picture of %s leads somewhere",
  (path, html) => {
    const addresses = [
      ...found(html, /<a [^>]*href="([^"]*)"/g),
      ...found(html, /<img [^>]*src="([^"]*)"/g),
    ];
    for (const address of addresses) {
      const file = new RegExp(`^${repository}/(?:blob|tree|edit)/main/([^#]+)`);
      const inRepository = file.exec(address)?.[1];
      if (inRepository) {
        expect(existsSync(join(root, inRepository)), address).toBe(true);
      } else if (!address.startsWith("https://")) {
        const [target, anchor] = decodeURI(address).split("#");
        const page = htmlOf.get(target || path);
        const isFile =
          site.files.has(target ?? "") ||
          existsSync(join(publicFiles, target ?? ""));
        expect(page !== undefined || isFile, address).toBe(true);
        if (anchor) expect(page, address).toContain(`id="${anchor}"`);
      }
    }
  },
);

test.each(pages)("%s has no id twice", (_, html) => {
  const ids = found(html, / id="([^"]*)"/g);
  expect(ids.toSorted()).toEqual([...new Set(ids)].toSorted());
});

test.each(pages)("%s is complete before scripts run", (path, html) => {
  const language = path.startsWith("/en/") ? "en" : "th";
  expect(html).toContain(`<html lang="${language}">`);
  expect(html).toContain(messages[language].footer.about);
  expect(html).toMatch(/<title>.+<\/title>/);
  expect(html).toMatch(/<meta name="description" content="[^"]+" \/>/);
  expect(html).toContain(`rel="canonical" href="${origin}${path}"`);
  expect(html).toContain(`${origin}/share-${language}.png`);
  expect(existsSync(join(publicFiles, `share-${language}.png`))).toBe(true);
});

test("the page data for scripts leaves out the text that is already there", () => {
  const html = htmlOf.get("/en/docs/install/") ?? "";
  const [data = ""] = found(html, /id="page">(.*?)<\/script>/g);
  expect(JSON.parse(data)).toMatchObject({ kind: "manual", name: "install" });
  expect(data).not.toContain("WebView2");
  expect(html).toContain("WebView2");
});

test("without a public address there is no canonical link", () => {
  expect(readSite().pages.get("/")?.()).not.toContain("canonical");
});

test("the changelog starts with the version offered for download", () => {
  expect(release.published[0]?.version).toBe(release.version);
  expect(htmlOf.get("/changelog/")).toContain("29 ธันวาคม");
  expect(htmlOf.get("/en/changelog/")).toContain("29 December 2026");
  expect(htmlOf.get("/en/changelog/")).not.toContain("เวอร์ชันแรก");
});

test("pictures are served as they are in docs", () => {
  const picture = site.files.get("/docs/images/th/mock.png")?.();
  expect(picture?.slice(1, 4).toString()).toBe("PNG");
});
