import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Token, Tokens } from "marked";
import type { Language } from "./language";
import { parseMarkdown, slugOf, textOf, textsOf, toHtml } from "./markdown";
import type { Command, ManualLink, ManualSection, Release } from "./page";
import release from "./release.json";
import type { SearchEntry } from "./search";

export const root = resolve(import.meta.dirname, "../../..");
const languageLine = /\*\*(ไทย|English)\*\*/;
const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();

interface Document {
  title: string;
  body: Token[];
}

function readDocument(language: Language, name: string): Document {
  const file = `docs/${language}/${name}.md`;
  const [title, ...rest] = parseMarkdown(
    readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n"),
  );
  if (title?.type !== "heading") throw new Error(`${file} ต้องเริ่มด้วยหัวข้อ`);
  return {
    title: textOf(title),
    body: rest.filter(
      ({ type, raw }) => !(type === "paragraph" && languageLine.test(raw)),
    ),
  };
}

function readLink({ tokens }: Tokens.ListItem): ManualLink {
  const inline = tokens.flatMap((token) =>
    "tokens" in token && token.tokens ? token.tokens : [token],
  );
  const link = inline.find((token) => token.type === "link") as Tokens.Link;
  return {
    name: link.href.replace(/\.md$/, ""),
    label: textOf(link),
    description: textsOf(inline.slice(inline.indexOf(link) + 1)).replace(
      /^: /,
      "",
    ),
  };
}

export function readOverview(language: Language) {
  const { title, body } = readDocument(language, "README");
  const menu: ManualSection[] = [];
  let lead = "";
  for (const token of body) {
    if (token.type === "heading") {
      menu.push({ title: textOf(token), links: [] });
    } else if (token.type === "list") {
      menu.at(-1)?.links.push(...(token as Tokens.List).items.map(readLink));
    } else {
      lead += textOf(token);
    }
  }
  return { title, lead, menu };
}

export function readManual(language: Language, name: string) {
  const { title, body } = readDocument(language, name);
  const folder = `docs/${language}`;
  return { title, html: toHtml(body, { root, folder, language }) };
}

export function readCommand(language: Language, name: string): Command {
  const command = readDocument(language, name).body.find(
    (token) => token.type === "code" && token.lang === "sh",
  );
  if (!command) throw new Error(`docs/${language}/${name}.md ต้องมีคำสั่ง`);
  const folder = `docs/${language}`;
  return { html: toHtml([command], { root, folder, language }) };
}

export function readReleases(language: Language): Release[] {
  return release.published.map(({ version, date }) => {
    const file = join(root, `docs/releases/${version}.md`);
    const [english = "", thai = ""] = readFileSync(file, "utf8")
      .replaceAll("\r\n", "\n")
      .split("\n---\n");
    const tokens = parseMarkdown((language === "th" ? thai : english).trim());
    const html = toHtml(tokens, { root, folder: "docs/releases", language });
    return { version, date, html };
  });
}

export function readSearch(language: Language): SearchEntry[] {
  const links = readOverview(language).menu.flatMap(({ links }) => links);
  return links.flatMap(({ name, description }) => {
    const { title, body } = readDocument(language, name);
    let last = {
      page: name,
      title,
      heading: "",
      anchor: "",
      text: description,
    };
    const entries: SearchEntry[] = [last];
    for (const token of body) {
      const text = squeeze(textOf(token));
      if (token.type === "heading") {
        last = {
          page: name,
          title,
          heading: text,
          anchor: slugOf(text),
          text: "",
        };
        entries.push(last);
      } else {
        last.text = squeeze(`${last.text} ${text}`);
      }
    }
    return entries;
  });
}

export function readPictures(): string[] {
  const folder = join(root, "docs/images");
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map((name) => `docs/images/${name.replaceAll("\\", "/")}`)
    .filter((name) => name.endsWith(".png") && existsSync(join(root, name)));
}
