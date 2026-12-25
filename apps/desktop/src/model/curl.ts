import type { LogEntry } from "@mockvia/engine";

export interface CurlRequest {
  method: string;
  url: string;
  headers: [string, string][];
  body: string;
}

const escapes: Readonly<Record<string, string>> = { n: "\n", r: "\r", t: "\t" };

function wordsOf(command: string): string[] {
  const text = command.replace(/(?:\\|\^)\r?\n/g, " ").trim();
  const words: string[] = [];
  let word: string | undefined;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] as string;
    if (/\s/.test(char)) {
      if (word !== undefined) words.push(word);
      word = undefined;
      continue;
    }
    word ??= "";
    if (char === "\\") {
      at += 1;
      word += text[at] ?? "";
      continue;
    }
    const ansi = char === "$" && text[at + 1] === "'";
    if (ansi) at += 1;
    const quote = ansi ? "'" : char;
    if (quote !== "'" && quote !== '"') {
      word += char;
      continue;
    }
    for (at += 1; at < text.length && text[at] !== quote; at += 1) {
      const inside = text[at] as string;
      if (inside !== "\\" || (quote === "'" && !ansi)) {
        word += inside;
        continue;
      }
      at += 1;
      const next = text[at] ?? "";
      const code = ansi && /^u[\da-f]{4}/i.exec(text.slice(at, at + 5))?.[0];
      if (code) {
        word += String.fromCharCode(Number.parseInt(code.slice(1), 16));
        at += 4;
      } else if (ansi) word += escapes[next] ?? next;
      else word += /["\\$`]/.test(next) ? next : `\\${next}`;
    }
  }
  if (word !== undefined) words.push(word);
  return words;
}

const shortWithValue = "XHduAebFomTw";
const aliases: Readonly<Record<string, string>> = {
  "-X": "--request",
  "-H": "--header",
  "-d": "--data",
  "-A": "--user-agent",
  "-b": "--cookie",
  "-e": "--referer",
};
const headerOptions: Readonly<Record<string, string>> = {
  "--user-agent": "User-Agent",
  "--cookie": "Cookie",
  "--referer": "Referer",
};
const dataOptions = new Set([
  "--data",
  "--data-raw",
  "--data-binary",
  "--data-ascii",
  "--data-urlencode",
  "--json",
]);
const otherWithValue = new Set([
  "--user",
  "--form",
  "--output",
  "--max-time",
  "--write-out",
  "--connect-timeout",
  "--proxy",
  "--cacert",
  "--cert",
  "--key",
  "--retry",
  "--resolve",
]);

function readOption(word: string): { name: string; value?: string } {
  if (word.startsWith("--")) {
    const [name = "", value] = word.split(/=(.*)/s);
    return value === undefined ? { name } : { name, value };
  }
  const short = word.slice(0, 2);
  const name = aliases[short] ?? short;
  return word.length > 2 && shortWithValue.includes(word[1] as string)
    ? { name, value: word.slice(2) }
    : { name };
}

export function parseCurl(command: string): CurlRequest | undefined {
  const [program, ...words] = wordsOf(command);
  if (program === undefined || !/^curl(\.exe)?$/i.test(program)) return;
  let method: string | undefined;
  let url: string | undefined;
  let asQuery = false;
  const headers: [string, string][] = [];
  const data: string[] = [];
  const addHeader = (name: string, value: string) => {
    const known = headers.some(
      ([other]) => other.toLowerCase() === name.toLowerCase(),
    );
    if (!known) headers.push([name, value]);
  };
  while (words.length > 0) {
    const word = words.shift() as string;
    if (!word.startsWith("-") || word === "-") {
      url ??= word;
      continue;
    }
    const { name, value } = readOption(word);
    const needsValue =
      name === "--request" ||
      name === "--header" ||
      name === "--url" ||
      name in headerOptions ||
      dataOptions.has(name) ||
      otherWithValue.has(name) ||
      (name.length === 2 && shortWithValue.includes(name[1] as string));
    const given = needsValue ? (value ?? words.shift() ?? "") : "";
    if (name === "--request") method = given.toUpperCase();
    else if (name === "--url") url = given;
    else if (name === "--get" || name === "-G") asQuery = true;
    else if (name === "--head" || name === "-I") method = "HEAD";
    else if (name === "--header") {
      const [, header, text] = /^([^:]+):\s*(.*)$/s.exec(given) ?? [];
      if (header !== undefined) headers.push([header.trim(), text as string]);
    } else if (name in headerOptions) {
      headers.push([headerOptions[name] as string, given]);
    } else if (dataOptions.has(name)) {
      data.push(given);
      if (name === "--json") addHeader("Content-Type", "application/json");
    }
  }
  if (url === undefined) return;
  const body = data.join("&");
  if (asQuery && body !== "") {
    const joint = url.includes("?") ? "&" : "?";
    return {
      method: method ?? "GET",
      url: `${url}${joint}${body}`,
      headers,
      body: "",
    };
  }
  if (body !== "") {
    addHeader("Content-Type", "application/x-www-form-urlencoded");
  }
  return {
    method: method ?? (body === "" ? "GET" : "POST"),
    url,
    headers,
    body,
  };
}

const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
const skipped = new Set(["host", "content-length", "connection"]);

export function toCurl(entry: LogEntry, server: string): string {
  const { method, url, headers, body } = entry;
  const parts = [`curl -X ${method} ${quote(`${server}${url}`)}`];
  for (const { name, value } of headers) {
    if (!skipped.has(name.toLowerCase())) {
      parts.push(`-H ${quote(`${name}: ${value}`)}`);
    }
  }
  if (body.text !== "") parts.push(`--data-raw ${quote(body.text)}`);
  return parts.join(" \\\n  ");
}
