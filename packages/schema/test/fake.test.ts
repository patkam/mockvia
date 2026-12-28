import { expect, test } from "vitest";
import {
  type MockFile,
  MockviaError,
  parseMock,
  parseProject,
  withVersion,
} from "../src/index.js";

const yaml = (response: string) =>
  `id: users\nmethod: GET\nurl: /users\ndefault: ok\nresponses:\n  ok: ${response}\n`;

function problemsOf(response: string): string[] {
  try {
    parseMock("users.yaml", yaml(response));
    return [];
  } catch (error) {
    if (!(error instanceof MockviaError)) throw error;
    return error.diagnostics.map(({ message }) => message);
  }
}

test.each([
  "{ body: { $repeat: 20, item: { name: '{{fake.name}}' } } }",
  "{ body: { users: { $repeat: 0, item: 1 } } }",
  "{ body: [{ $repeat: '{{query.limit | 20}}', item: null }] }",
  "{ fake: { locale: en }, headers: { X-Id: '{{fake.uuid}}' } }",
  "{ headers: { Content-Type: text/plain }, body: '\"$repeat\": 1' }",
])("accepts the response %s", (response) => {
  expect(problemsOf(response)).toEqual([]);
});

test.each([
  ["{ body: { $repeat: 2 } }", "ต้องคู่กับ item"],
  ["{ body: { $repeat: 2, item: 1, total: 2 } }", "ต้องคู่กับ item"],
  ["{ body: { a: [{ $repeat: 10001, item: 1 }] } }", "0 ถึง 10000"],
  ["{ body: { $repeat: -1, item: 1 } }", "0 ถึง 10000"],
  ["{ body: { $repeat: 1.5, item: 1 } }", "0 ถึง 10000"],
  ["{ body: { $repeat: true, item: 1 } }", "0 ถึง 10000"],
  ["{ body: { $repeat: '20', item: 1 } }", "0 ถึง 10000"],
  ["{ body: { $repeat: '1{{query.a}}', item: 1 } }", "0 ถึง 10000"],
  ["{ body: { $repeat: '{{quer.a}}', item: 1 } }", 'หมายถึง "query"'],
  ["{ fake: { locale: fr } }", "ต้องเป็น th, en"],
  [
    '{ headers: { Content-Type: application/json }, body: \'{"$repeat": 2, "item": 12345678901234567890}\' }',
    "ใช้ $repeat ใน body ที่เก็บเป็นข้อความไม่ได้",
  ],
])("explains what is wrong with %s", (response, message) => {
  expect(problemsOf(response)).toEqual([expect.stringContaining(message)]);
});

test("reads the language and seed of a project", () => {
  const { project } = parseProject(
    "mockvia.yaml",
    "name: x\nfake: { locale: en, seed: 7 }\n",
  );
  expect(project.fake).toEqual({ locale: "en", seed: 7 });
  expect(() =>
    parseProject("mockvia.yaml", "name: x\nfake: { seed: 1.5 }\n"),
  ).toThrow(MockviaError);
});

test.each([
  [{ body: { name: "{{fake.name}}" } }, 2],
  [{ headers: { "X-Id": "{{ fake.uuid }}" } }, 2],
  [{ body: [{ $repeat: 2, item: 1 }] }, 2],
  [{ fake: { locale: "en" } }, 2],
  [{ body: { name: "{{body.name}}", fake: "fake.name" } }, undefined],
] as [MockFile["responses"][string], number | undefined][])(
  "the response %j is saved as version %s",
  (response, version) => {
    const mock: MockFile = {
      id: "users",
      method: "GET",
      url: "/users",
      responses: { ok: response },
    };
    expect(withVersion(mock).schemaVersion).toBe(version);
  },
);
