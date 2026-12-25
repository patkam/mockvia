import type { LogEntry } from "@mockvia/engine";
import { expect, test } from "vitest";
import { parseCurl, toCurl } from "../src/model/curl.js";
import {
  conditionsOf,
  fromBulk,
  headerRowsOf,
  headersOf,
  newRow,
  notesOf,
  rowsOf,
  splitUrl,
  toBulk,
} from "../src/model/rows.js";

test("rows keep the type of a value until it is edited", () => {
  const on = { age: 18, ok: true, none: null, name: "a" };
  const off = {
    q: { regex: "a+", ignoreCase: true },
    r: { regex: "b" },
    has: { exists: true },
    no: { exists: false },
  };
  const rows = rowsOf(on, off, { age: "อายุ" });
  expect(conditionsOf(rows)).toEqual(on);
  expect(conditionsOf(rows, false)).toEqual(off);
  expect(notesOf(rows)).toEqual({ age: "อายุ" });
  const [age] = rows;
  expect(conditionsOf([{ ...(age as (typeof rows)[0]), value: "19" }])).toEqual(
    { age: "19" },
  );
  expect(conditionsOf([newRow({ value: "no name" })])).toEqual({});
});

test("repeated headers become a list and come back as rows", () => {
  const headers = { "Set-Cookie": ["a=1", "b=2"], ETag: "x" };
  const rows = headerRowsOf(headers, { Old: "1" }, { "Set-Cookie": "คู่" });
  expect(rows.map(({ note }) => note)).toEqual(["คู่", "", "", ""]);
  expect(headersOf(rows)).toEqual(headers);
  expect(headersOf(rows, false)).toEqual({ Old: "1" });
  const three = [...rows, newRow({ name: "Set-Cookie", value: "c=3" })];
  expect(headersOf(three)["Set-Cookie"]).toEqual(["a=1", "b=2", "c=3"]);
});

test("bulk text reads back and keeps what it cannot show", () => {
  const rows = [
    newRow({ name: "page", value: "1", note: "หน้า" }),
    newRow({ name: "q", value: "a:b", on: false, kind: "regex" }),
    newRow(),
  ];
  const text = toBulk(rows);
  expect(text).toBe("page:1\n//q:a:b");
  expect(fromBulk(text, rows)).toEqual(rows.slice(0, 2));
  const next = fromBulk("page: 2\n\n// new : x\nonly", rows);
  expect(next).toMatchObject([
    { name: "page", value: "2", note: "หน้า", on: true },
    { name: "new", value: "x", on: false, kind: "is" },
    { name: "only", value: "" },
  ]);
});

test("a full URL splits into its path and params", () => {
  const { path, query } = splitUrl("https://a.co/x?name=%E0%B8%81&b=1#top");
  expect(path).toBe("/x");
  expect(query).toMatchObject([
    { name: "name", value: "ก" },
    { name: "b", value: "1" },
  ]);
  expect(splitUrl("http://a.co").path).toBe("/");
});

test("cURL from DevTools, Postman and the command prompt is read", () => {
  expect(
    parseCurl(`curl 'https://a.co/login?x=1' \\
  -H 'content-type: application/json' \\
  -H 'x-empty;' \\
  --data-raw $'{"name":"it\\'s \\u0e01\\n"}' \\
  --compressed`),
  ).toEqual({
    method: "POST",
    url: "https://a.co/login?x=1",
    headers: [["content-type", "application/json"]],
    body: '{"name":"it\'s ก\n"}',
  });
  expect(
    parseCurl(
      `curl --location --request put "https://a.co/a\\"b\\d" --header "A: 1" -u me:x`,
    ),
  ).toEqual({
    method: "PUT",
    url: 'https://a.co/a"b\\d',
    headers: [["A", "1"]],
    body: "",
  });
  expect(
    parseCurl(
      "curl.exe -XPOST --url=http://a.co -d a=1 -db=2 ^\n -A agent -b c=1 -e ref -o out",
    ),
  ).toEqual({
    method: "POST",
    url: "http://a.co",
    headers: [
      ["User-Agent", "agent"],
      ["Cookie", "c=1"],
      ["Referer", "ref"],
      ["Content-Type", "application/x-www-form-urlencoded"],
    ],
    body: "a=1&b=2",
  });
});

test("cURL options that change the request are followed", () => {
  expect(parseCurl("curl -G http://a.co/s?x=1 -d q=a")).toMatchObject({
    method: "GET",
    url: "http://a.co/s?x=1&q=a",
    body: "",
  });
  expect(parseCurl("curl --get http://a.co/s -d q=a")?.url).toBe(
    "http://a.co/s?q=a",
  );
  expect(parseCurl("curl -I http://a.co")?.method).toBe("HEAD");
  expect(parseCurl("curl http://a.co --json '{}' -H")).toMatchObject({
    headers: [["Content-Type", "application/json"]],
    body: "{}",
  });
  expect(parseCurl("curl http://a.co/a\\ b $x ''")?.url).toBe(
    "http://a.co/a b",
  );
  expect(parseCurl("curl")).toBeUndefined();
  expect(parseCurl("wget http://a.co")).toBeUndefined();
  expect(parseCurl("")).toBeUndefined();
});

test("a logged request becomes cURL that reads back", () => {
  const entry = {
    method: "POST",
    url: "/a?b='x'",
    headers: [
      { name: "Host", value: "localhost" },
      { name: "X-Name", value: "it's" },
    ],
    body: { text: '{"a":1}', size: 7, truncated: false },
  } as LogEntry;
  const text = toCurl(entry, "http://localhost:4000");
  expect(parseCurl(text)).toMatchObject({
    method: "POST",
    url: "http://localhost:4000/a?b='x'",
    headers: expect.arrayContaining([["X-Name", "it's"]]),
    body: '{"a":1}',
  });
  expect(text).not.toContain("Host");
  const empty = { ...entry, body: { ...entry.body, text: "" } };
  expect(toCurl(empty, "")).not.toContain("--data-raw");
});
