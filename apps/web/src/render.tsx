import { renderToString } from "react-dom/server";
import { homeOf, type Language, messages } from "./language";
import { Site } from "./site";

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

function headOf(language: Language, origin?: string): string {
  const { title, description } = messages[language].head;
  const tags = [
    `<title>${escapeText(title)}</title>`,
    `<meta name="description" content="${escapeText(description)}" />`,
    `<meta property="og:title" content="${escapeText(title)}" />`,
    `<meta property="og:description" content="${escapeText(description)}" />`,
    `<meta property="og:type" content="website" />`,
  ];
  if (origin) {
    tags.push(
      `<link rel="canonical" href="${origin}${homeOf[language]}" />`,
      `<link rel="alternate" hreflang="th" href="${origin}${homeOf.th}" />`,
      `<link rel="alternate" hreflang="en" href="${origin}${homeOf.en}" />`,
      `<meta property="og:image" content="${origin}/share-${language}.png" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    );
  }
  return tags.join("\n    ");
}

export function renderPage(
  html: string,
  language: Language,
  origin?: string,
): string {
  const page = renderToString(<Site language={language} />);
  return html
    .replace("</head>", () => `  ${headOf(language, origin)}\n  </head>`)
    .replace('<div id="root">', () => `<div id="root">${page}`);
}
