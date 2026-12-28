import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openApiDocument } from "@mockvia/importers";
import { expect, test } from "vitest";
import { openApiOf } from "../src/openapi.js";
import { openControl } from "./open-api.js";

test("the document opens as OpenAPI with every reference in place", async () => {
  const folder = await mkdtemp(join(tmpdir(), "mockvia-"));
  try {
    const file = join(folder, "control.json");
    await writeFile(file, JSON.stringify(openApiOf("1.0.0")));
    const { kind, operations, problems } = await openApiDocument(file);
    expect(kind).toBe("openapi");
    expect(problems).toEqual([]);
    expect(operations.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /health",
      "POST /reload",
      "GET /routes",
      "PUT /routes/{routeId}/override",
      "DELETE /routes/{routeId}/override",
      "PUT /preset",
      "POST /reset",
      "GET /log",
      "DELETE /log",
      "POST /match",
      "GET /ws",
      "POST /ws/{routeId}/send",
      "GET /coverage",
      "POST /coverage/start",
      "POST /state/reset",
      "GET /state/{name}",
      "PUT /state/{name}",
      "GET /sessions",
      "DELETE /sessions/{name}",
      "GET /drift",
      "POST /drift",
      "GET /openapi.json",
    ]);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("every endpoint in the document exists", async () => {
  const { ask } = await openControl();
  const reply = await ask("openapi.json");
  const { paths } = (await reply.json()) as { paths: Record<string, object> };
  for (const [path, methods] of Object.entries(paths)) {
    for (const method of Object.keys(methods)) {
      const real = path.slice(1).replace(/\{\w+\}/, "login");
      const answer = await ask(real, { method: method.toUpperCase() });
      const text = await answer.text();
      const { error } = text ? JSON.parse(text) : {};
      expect(error?.code, path).not.toBe("ENDPOINT_NOT_FOUND");
    }
  }
});
