import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { Marked, type Token, type Tokens, type TokensList } from "marked";
import { repository } from "./addresses";
import { type Language, messages } from "./language";
import { docsPage } from "./page";

const codeTitles: Record<string, string> = {
  sh: "Terminal",
  yaml: "YAML",
  json: "JSON",
  ts: "TypeScript",
};

export const parseMarkdown = (text: string): TokensList =>
  new Marked().lexer(text);

export const slugOf = (heading: string) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replaceAll(" ", "-");

export function textOf(token: Token): string {
  switch (token.type) {
    case "space":
    case "hr":
    case "html":
    case "checkbox":
      return "";
    case "br":
      return " ";
    case "list":
      return (token as Tokens.List).items.map(textOf).join(" ");
    case "table": {
      const { header, rows } = token as Tokens.Table;
      return [header, ...rows]
        .flat()
        .map((cell) => textsOf(cell.tokens))
        .join(" ");
    }
  }
  if ("tokens" in token && token.tokens) return textsOf(token.tokens);
  return "text" in token ? token.text : "";
}

const blocks = new Set(["paragraph", "list", "code", "blockquote", "table"]);

export const textsOf = (tokens: Token[]) =>
  tokens
    .map((token) =>
      blocks.has(token.type) ? ` ${textOf(token)} ` : textOf(token),
    )
    .join("");

export function webAddress(href: string, folder: string): string {
  const inRepository = `${repository}/blob/main/`;
  const isOurs = href.startsWith(inRepository);
  if (href.startsWith("#") || (/^https?:/.test(href) && !isOurs)) return href;
  const [path = "", anchor] = (
    isOurs ? href.slice(inRepository.length) : posix.join(folder, href)
  ).split("#");
  const end = anchor === undefined ? "" : `#${anchor}`;
  const page = /^docs\/(th|en)\/([\w-]+)\.md$/.exec(path);
  if (page) return `${docsPage(page[1] as Language, page[2])}${end}`;
  if (path.startsWith("docs/images/")) return `/${path}`;
  const kind = posix.extname(path) ? "blob" : "tree";
  return `${repository}/${kind}/main/${path}${end}`;
}

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function sizeOf(file: string) {
  const header = readFileSync(file).subarray(16, 24);
  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) };
}

interface Place {
  root: string;
  folder: string;
  language: Language;
}

export function toHtml(tokens: Token[], { root, folder, language }: Place) {
  const { copy, copied, openPicture } = messages[language].manual;
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        return `<h${depth} id="${escapeHtml(slugOf(textsOf(tokens)))}">${text}</h${depth}>\n`;
      },
      code({ text, lang = "" }) {
        const title = codeTitles[lang] ?? "";
        return `<figure><figcaption><span>${title}</span><button type="button" data-copy="${copy}" data-copied="${copied}"><span aria-live="polite">${copy}</span></button></figcaption><pre tabindex="0"><code>${escapeHtml(text)}</code></pre></figure>\n`;
      },
      image({ href, text }) {
        const { width, height } = sizeOf(join(root, href));
        return `<a class="picture" href="${href}" title="${openPicture}"><img src="${href}" alt="${escapeHtml(text)}" width="${width}" height="${height}" loading="lazy" /></a>`;
      },
      table(token) {
        const cells = (row: Tokens.TableCell[], tag: string) =>
          `<tr>${row.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join("")}</tr>`;
        const rows = token.rows.map((row) => cells(row, "td")).join("");
        return `<div class="wide"><table><thead>${cells(token.header, "th")}</thead><tbody>${rows}</tbody></table></div>\n`;
      },
    },
  });
  marked.walkTokens(tokens, (token) => {
    if (token.type === "link" || token.type === "image") {
      token.href = webAddress(token.href, folder);
    }
  });
  return marked.parser(tokens);
}
