import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { type Language, languages, messages } from "./language";
import {
  readCommand,
  readManual,
  readOverview,
  readPictures,
  readReleases,
  readSearch,
  root,
} from "./manual";
import { type Page, pathOf, searchFile } from "./page";
import { Site } from "./site";
import { themeScript } from "./theme";

interface SitePage {
  language: Language;
  page: Page;
  title: string;
  description: string;
}

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

function pagesIn(language: Language): SitePage[] {
  const { head, download, changelog } = messages[language];
  const { title, lead, menu } = readOverview(language);
  return [
    { language, page: { kind: "home" }, ...head },
    {
      language,
      page: { kind: "overview", title, lead, menu },
      title,
      description: lead,
    },
    ...menu
      .flatMap(({ links }) => links)
      .map(({ name, description }): SitePage => {
        const { title, html } = readManual(language, name);
        return {
          language,
          page: { kind: "manual", name, title, menu, html },
          title: `${title} | Mockvia`,
          description: `${title}: ${description}`,
        };
      }),
    {
      language,
      page: {
        kind: "download",
        cli: readCommand(language, "install"),
        mcp: readCommand(language, "claude"),
      },
      title: download.title,
      description: download.description,
    },
    {
      language,
      page: { kind: "changelog", releases: readReleases(language) },
      title: `${changelog.title} | Mockvia`,
      description: changelog.description,
    },
  ];
}

function headOf(
  { language, page, title, description }: SitePage,
  origin?: string,
): string {
  const tags = [
    `<title>${escapeText(title)}</title>`,
    `<meta name="description" content="${escapeText(description)}" />`,
    `<meta property="og:title" content="${escapeText(title)}" />`,
    `<meta property="og:description" content="${escapeText(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<script>${themeScript}</script>`,
  ];
  if (origin) {
    tags.push(
      `<link rel="canonical" href="${origin}${pathOf(language, page)}" />`,
      `<link rel="alternate" hreflang="th" href="${origin}${pathOf("th", page)}" />`,
      `<link rel="alternate" hreflang="en" href="${origin}${pathOf("en", page)}" />`,
      `<meta property="og:image" content="${origin}/share-${language}.png" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    );
  }
  return tags.join("\n    ");
}

const withoutHtml = (page: Page) =>
  JSON.stringify(page, (key, value) =>
    key === "html" ? undefined : value,
  ).replaceAll("<", "\\u003c");

export function renderPage(
  template: string,
  sitePage: SitePage,
  origin?: string,
): string {
  const { language, page } = sitePage;
  const body = renderToString(<Site language={language} page={page} />);
  const data = `<script type="application/json" id="page">${withoutHtml(page)}</script>`;
  return template
    .replace(/<html lang="\w+">/, `<html lang="${language}">`)
    .replace("</head>", () => `  ${headOf(sitePage, origin)}\n  </head>`)
    .replace(
      '<div id="root"></div>',
      () => `<div id="root">${body}</div>\n    ${data}`,
    );
}

export function readSite(origin?: string) {
  const pages = languages.flatMap(pagesIn);
  const template = readFileSync(join(import.meta.dirname, "page.html"), "utf8");
  return {
    pages: new Map(
      pages.map((sitePage) => [
        pathOf(sitePage.language, sitePage.page),
        () => renderPage(template, sitePage, origin),
      ]),
    ),
    files: new Map<string, () => string | Uint8Array>([
      ...languages.map(
        (language) =>
          [
            searchFile(language),
            () => JSON.stringify(readSearch(language)),
          ] as const,
      ),
      ...readPictures().map(
        (name) => [`/${name}`, () => readFileSync(join(root, name))] as const,
      ),
    ]),
  };
}
