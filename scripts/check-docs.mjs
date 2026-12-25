import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const problems = [];
const pagesOf = async (language) =>
  (await readdir(join(root, "docs", language))).sort();
const fence = /^\s*```(\w*)/;

function linesOutsideCode(text) {
  let isCode = false;
  return text.split("\n").filter((line) => {
    if (fence.test(line)) {
      isCode = !isCode;
      return false;
    }
    return !isCode;
  });
}

const headingsOf = (text) =>
  linesOutsideCode(text).filter((line) => /^#+ /.test(line));

const slugOf = (heading) =>
  heading
    .replace(/^#+ /, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replaceAll(" ", "-");

function outlineOf(text) {
  const kinds = [
    [/^\s*(#+) /, (mark) => mark],
    [fence, (language) => `code ${language}`],
    [/^\s*(\|)/, () => "table row"],
    [/^\s*(\d+\.|-) /, () => "list item"],
    [/^\s*(!)\[/, () => "image"],
  ];
  return text.split("\n").flatMap((line) => {
    for (const [pattern, nameOf] of kinds) {
      const found = pattern.exec(line);
      if (found) return [nameOf(found[1])];
    }
    return [];
  });
}

async function checkPair(english, thai) {
  const [en, th] = await Promise.all(
    [english, thai].map(async (file) =>
      outlineOf(await readFile(join(root, file), "utf8")),
    ),
  );
  const index = en.findIndex((part, place) => part !== th[place]);
  const place = index < 0 && th.length > en.length ? en.length : index;
  if (place < 0) return;
  problems.push(
    `${thai}: ส่วนที่ ${place + 1} เป็น ${th[place] ?? "ไม่มี"} แต่ ${english} เป็น ${en[place] ?? "ไม่มี"}`,
  );
}

async function checkLinks(file) {
  const text = linesOutsideCode(await readFile(join(root, file), "utf8"));
  for (const [, link] of text.join("\n").matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^https?:/.test(link)) continue;
    const [path, anchor] = decodeURI(link).split("#");
    const target = path ? join(root, dirname(file), path) : join(root, file);
    if (!existsSync(target)) {
      problems.push(`${file}: ไม่มี ${link}`);
    } else if (anchor !== undefined) {
      const slugs = headingsOf(await readFile(target, "utf8")).map(slugOf);
      if (!slugs.includes(anchor)) {
        problems.push(`${file}: ${relative(root, target)} ไม่มีหัวข้อ ${anchor}`);
      }
    }
  }
}

const [english, thai] = await Promise.all(["en", "th"].map(pagesOf));
for (const page of new Set([...english, ...thai])) {
  if (!english.includes(page) || !thai.includes(page)) {
    problems.push(`docs/${page}: ต้องมีทั้งใน en/ และ th/`);
  }
}
const pairs = [
  ["README.md", "README.th.md"],
  ...english
    .filter((page) => thai.includes(page))
    .map((page) => [`docs/en/${page}`, `docs/th/${page}`]),
];
await Promise.all([
  ...pairs.map(([en, th]) => checkPair(en, th)),
  ...pairs.flat().map(checkLinks),
]);
for (const problem of problems) console.error(problem);
process.exitCode = problems.length > 0 ? 1 : 0;
