import { groupsVersion, schemaVersion } from "./common.js";
import { conditionsIn, hasConditions, readsBody } from "./conditions.js";
import { type Diagnostic, MockviaError } from "./diagnostics.js";
import { shadowedMatchers } from "./matcher-order.js";
import { type MockFile, mockFileKeys, mockFileSchema } from "./mock-file.js";
import {
  defaultControlPort,
  defaultPort,
  type ProjectFile,
  projectFileKeys,
  projectFileSchema,
} from "./project-file.js";
import { didYouMean } from "./suggest.js";
import { storesOf, templateTexts } from "./template.js";
import { validate } from "./validate.js";
import { type Path, YamlSource } from "./yaml-source.js";

export interface ParsedMock {
  mock: MockFile;
  source: YamlSource;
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
    { path: ["websocket", "connect"], response: mock.websocket?.connect },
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
  return (mock.matchers ?? []).flatMap((matcher, index) => {
    const { id, response } = matcher;
    const path = ["matchers", index];
    if (response === undefined) {
      return [
        source.at(
          path,
          `matcher "${id}" ยังไม่โยงไป response จึงไม่ถูกใช้ ให้ใส่ response`,
        ),
      ];
    }
    return hasConditions(matcher)
      ? []
      : [
          source.at(
            path,
            `matcher "${id}" ไม่มีเงื่อนไข จึงไม่ถูกใช้ ให้ใส่ query หรือ body`,
          ),
        ];
  });
}

function unreachableMatchers(
  source: YamlSource,
  { matchers = [] }: MockFile,
): Diagnostic[] {
  return shadowedMatchers(matchers).map(({ index, by }) =>
    source.at(
      ["matchers", index],
      `matcher "${matchers[index]?.id}" ไม่มีทางถูกใช้ เพราะ "${by}" ที่อยู่ก่อนกว้างกว่า ให้ย้ายขึ้นไปก่อน "${by}"`,
    ),
  );
}

function wrongStores(source: YamlSource, mock: MockFile): Diagnostic[] {
  const { matchers = [], responses, state } = mock;
  const advice = state
    ? `mock นี้ใช้ store "${state}" เท่านั้น`
    : "ให้ใส่ state ที่ mock นี้ เช่น state: cart";
  const uses = [
    ...Object.entries(responses).map(([id, response]) => ({
      path: ["responses", id, "state"],
      used: response.state,
    })),
    ...matchers.map((matcher, index) => ({
      path: ["matchers", index, "state"],
      used: matcher.state,
    })),
  ];
  const unbound = uses.flatMap(({ path, used }) =>
    used && !state
      ? [source.atKey(path, `ใช้ store ไม่ได้เพราะ mock ไม่ได้ผูกกับ store ${advice}`)]
      : [],
  );
  const misnamed = templateTexts({ responses, matchers }).flatMap(
    ({ path, text }) =>
      storesOf(text)
        .filter((store) => store !== state)
        .map((store) =>
          source.at(path, `template อ่าน store "${store}" ไม่ได้ ${advice}`),
        ),
  );
  return [...unbound, ...misnamed];
}

function wrongGraphql(source: YamlSource, mock: MockFile): Diagnostic[] {
  const { graphql, method, responses } = mock;
  if (!graphql) return [];
  const resources = Object.entries(responses).flatMap(([id, { resource }]) =>
    resource === undefined
      ? []
      : [
          source.at(
            ["responses", id, "resource"],
            "mock ของ GraphQL ใช้ resource ไม่ได้",
          ),
        ],
  );
  const message = "mock ของ GraphQL ต้องใช้ method POST ซึ่งรับ GET ให้ด้วย";
  return method === "POST"
    ? resources
    : [source.at(["method"], message), ...resources];
}

const usedByWebsocket = new Set(["label", "messages", "state", "fake"]);

function wrongWebsocket(source: YamlSource, mock: MockFile): Diagnostic[] {
  const { method, graphql, responses, matchers = [] } = mock;
  const responseKeys = Object.entries(responses).flatMap(([id, response]) =>
    Object.keys(response).map((key) => ({
      key,
      path: ["responses", id, key],
    })),
  );
  if (!mock.websocket) {
    const advice = "ใช้ได้เฉพาะ mock ของ WebSocket ให้ใส่ websocket: {} ที่ mock นี้";
    return [
      ...responseKeys
        .filter(({ key }) => key === "messages")
        .map(({ path }) => source.atKey(path, advice)),
      ...matchers.flatMap(({ when }, index) =>
        when ? [source.atKey(["matchers", index, "when"], advice)] : [],
      ),
    ];
  }
  return [
    ...(method === "GET"
      ? []
      : [source.at(["method"], "mock ของ WebSocket ต้องใช้ method GET")]),
    ...(graphql
      ? [source.atKey(["graphql"], "ใช้พร้อมกับ websocket ใน mock เดียวกันไม่ได้")]
      : []),
    ...responseKeys
      .filter(({ key }) => !usedByWebsocket.has(key))
      .map(({ key, path }) =>
        source.atKey(
          path,
          `mock ของ WebSocket ใช้ ${key} ใน response ไม่ได้ ให้ใส่สิ่งที่จะส่งใน messages`,
        ),
      ),
    ...matchers.flatMap((matcher, index) =>
      matcher.when && readsBody(conditionsIn(matcher))
        ? [
            source.at(
              ["matchers", index],
              `matcher "${matcher.id}" ตรวจตอนเชื่อมต่อ จึงตรวจ body ไม่ได้ ให้ใช้ query หรือ headers`,
            ),
          ]
        : [],
    ),
  ];
}

export function parseMock(file: string, text: string): ParsedMock {
  const source = new YamlSource(file, text);
  const mock = validate(source, mockFileSchema, mockFileKeys, groupsVersion);
  throwIfAny([
    ...brokenWires(source, mock),
    ...repeatedMatchers(source, mock),
    ...wrongStores(source, mock),
    ...wrongGraphql(source, mock),
    ...wrongWebsocket(source, mock),
  ]);
  return {
    mock,
    source,
    warnings: [
      ...unusedMatchers(source, mock),
      ...unreachableMatchers(source, mock),
    ],
  };
}

export function parseProject(file: string, text: string): ParsedProject {
  const source = new YamlSource(file, text);
  const project = validate(
    source,
    projectFileSchema,
    projectFileKeys,
    schemaVersion,
  );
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
