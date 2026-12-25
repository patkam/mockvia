import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { statuses } from "../src/failures.js";
import { openApiOf } from "../src/openapi.js";

const { paths } = openApiOf("1.0.0") as {
  paths: Record<string, Record<string, unknown>>;
};
const endpoints = Object.entries(paths).flatMap(([path, methods]) =>
  Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
);

test.each(["en", "th"])(
  "the reference in %s lists every endpoint and error code",
  async (language) => {
    const file = `../../../docs/${language}/reference-control-api.md`;
    const text = await readFile(new URL(file, import.meta.url), "utf8");
    const rows = [...text.matchAll(/^\| `([A-Z]+ \/\S+)` +\|/gm)].map(
      ([, endpoint]) => endpoint,
    );
    expect(rows.toSorted()).toEqual(endpoints.toSorted());
    const codes = [...text.matchAll(/^\| `([A-Z_]+)` +\| (\d+) +\|/gm)].map(
      ([, code, status]) => [code, Number(status)],
    );
    expect(Object.fromEntries(codes)).toEqual(statuses);
  },
);
