import { type Diagnostic, MockviaError } from "./diagnostics.js";
import { type MockFile, mockFileKeys, mockFileSchema } from "./mock-file.js";
import {
  defaultControlPort,
  defaultPort,
  type ProjectFile,
  projectFileKeys,
  projectFileSchema,
} from "./project-file.js";
import { didYouMean } from "./suggest.js";
import { validate } from "./validate.js";
import { type Path, YamlSource } from "./yaml-source.js";

export interface ParsedMock {
  mock: MockFile;
  warnings: Diagnostic[];
}

export interface ParsedProject {
  project: ProjectFile;
  source: YamlSource;
}

function throwIfAny(errors: readonly Diagnostic[]): void {
  if (errors.length > 0) throw new MockviaError(errors);
}

export function missingResponse(id: string, mock: MockFile): string {
  const known = Object.keys(mock.responses);
  const available =
    known.length > 0 ? `ที่มีคือ ${known.join(", ")}` : "ซึ่งยังไม่มี response เลย";
  return `ไม่มี response "${id}" ใน mock "${mock.id}" ${available}${didYouMean(id, known)} ให้เพิ่ม response นี้หรือแก้ชื่อให้ตรง`;
}

function brokenWires(source: YamlSource, mock: MockFile): Diagnostic[] {
  const wires: { path: Path; response: string | undefined }[] = [
    { path: ["default"], response: mock.default },
    ...(mock.matchers ?? []).map(({ response }, index) => ({
      path: ["matchers", index, "response"],
      response,
    })),
  ];
  return wires.flatMap(({ path, response }) =>
    response === undefined || Object.hasOwn(mock.responses, response)
      ? []
      : [source.at(path, missingResponse(response, mock))],
  );
}

function repeatedMatchers(source: YamlSource, mock: MockFile): Diagnostic[] {
  const ids = (mock.matchers ?? []).map(({ id }) => id);
  return ids.flatMap((id, index) =>
    ids.indexOf(id) === index
      ? []
      : [
          source.at(
            ["matchers", index, "id"],
            `มี matcher "${id}" แล้วใน mock นี้ ให้เปลี่ยนชื่อ`,
          ),
        ],
  );
}

function unusedMatchers(source: YamlSource, mock: MockFile): Diagnostic[] {
  return (mock.matchers ?? []).flatMap(
    ({ id, query, body, response }, index) => {
      const path = ["matchers", index];
      if (response === undefined) {
        return [
          source.at(
            path,
            `matcher "${id}" ยังไม่โยงไป response จึงไม่ถูกใช้ ให้ใส่ response`,
          ),
        ];
      }
      return body === undefined && Object.keys(query ?? {}).length === 0
        ? [
            source.at(
              path,
              `matcher "${id}" ไม่มีเงื่อนไข จึงไม่ถูกใช้ ให้ใส่ query หรือ body`,
            ),
          ]
        : [];
    },
  );
}

export function parseMock(file: string, text: string): ParsedMock {
  const source = new YamlSource(file, text);
  const mock = validate(source, mockFileSchema, mockFileKeys);
  throwIfAny([...brokenWires(source, mock), ...repeatedMatchers(source, mock)]);
  return { mock, warnings: unusedMatchers(source, mock) };
}

export function parseProject(file: string, text: string): ParsedProject {
  const source = new YamlSource(file, text);
  const project = validate(source, projectFileSchema, projectFileKeys);
  const { port = defaultPort, controlPort = defaultControlPort } = project;
  if (port === controlPort) {
    const field = project.controlPort === undefined ? "port" : "controlPort";
    throw new MockviaError([
      source.at(
        [field],
        `port และ controlPort เป็น ${port} เหมือนกัน ให้เปลี่ยนตัวใดตัวหนึ่ง`,
      ),
    ]);
  }
  return { project, source };
}
