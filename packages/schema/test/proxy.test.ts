import { expect, test } from "vitest";
import {
  fillVariables,
  freeId,
  isSecretName,
  type MockviaError,
  parseProject,
  slug,
} from "../src/index.js";

const target = "https://api.example.com/v1";

function problemsOf(proxy: object): string[] {
  try {
    parseProject("mockvia.yaml", JSON.stringify({ name: "x", proxy }));
    return [];
  } catch (error) {
    return (error as MockviaError).diagnostics.map(({ message }) => message);
  }
}

test("a proxy has a target, headers and paths to record", () => {
  const headers = { Authorization: `Bearer \${TOKEN}`, "X-Env": "staging" };
  expect(problemsOf({ target })).toEqual([]);
  expect(problemsOf({ target, headers, record: ["/api/*"] })).toEqual([]);
});

test.each([
  [{ target: "ftp://x" }, "http://"],
  [{ target: "not a url" }, "http://"],
  [{ target: "https://ann:pw@api.test" }, "headers"],
  [{ target: "https://api.test/?key=1" }, "headers"],
  [{ target, headers: { Authorization: "Bearer abc" } }, ".env"],
  [{ target, headers: { "x-api-key": "abc" } }, ".env"],
  [{ target, headers: { Cookie: "a=1" } }, ".env"],
  [{ target, headers: { "X-Name": "ก" } }, "ภาษาไทย"],
  [{ target, record: ["api/*"] }, "ขึ้นต้นด้วย /"],
])("%j is explained", (proxy, message) => {
  expect(problemsOf(proxy)).toEqual([expect.stringContaining(message)]);
});

test("secret names are found in any style", () => {
  const names = ["newPassword", "access_token", "X-API-Key", "smsOtp", "pwd"];
  expect(names.filter((name) => !isSecretName(name))).toEqual([]);
  expect(["name", "id", "key", "option"].filter(isSecretName)).toEqual([]);
});

test("a variable without a value is left out", () => {
  expect(fillVariables(`a \${B} \${C}`, { B: "b" })).toBe("a b ");
});

test("a taken id gets a number", () => {
  expect(freeId("a", ["a", "a-2"])).toBe("a-3");
  expect(freeId("b", ["a"])).toBe("b");
});

test("a slug is short enough for a file name", () => {
  expect(slug(`GET /${"a/".repeat(200)}`).length).toBeLessThanOrEqual(100);
});

test.each([
  ["openapi.yaml", true],
  ["../api/openapi.json", true],
  ["https://api.test/openapi.json", true],
  ["https://ann:pw@api.test/openapi.json", false],
  ["https://", false],
])("the OpenAPI source %s is accepted: %s", (openapi, isFine) => {
  const read = () =>
    parseProject("mockvia.yaml", JSON.stringify({ name: "a", openapi }));
  if (isFine) expect(read().project.openapi).toBe(openapi);
  else expect(read).toThrow("ชื่อผู้ใช้");
});
