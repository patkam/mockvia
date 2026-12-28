import { type Shape, sampleBody } from "@mockvia/importers";
import {
  type Exchange,
  readJson,
  recordedResponse,
  type Secret,
} from "@mockvia/proxy";
import {
  type MockFile,
  type MockResponse,
  MockviaError,
} from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import type { Against } from "./check.js";
import { openProjectDocument, openProjectGraphql } from "./check-project.js";
import { compare } from "./compare.js";
import { graphqlAnswer } from "./graphql-check.js";
import { jsonShape } from "./json-shape.js";
import { RealApi, sendersOf } from "./live-check.js";
import { mockBody } from "./mock-body.js";
import { documentedResponse, findOperation } from "./openapi-check.js";

export interface FixOptions {
  mock: string;
  response: string;
  against: Against;
  way: "fill" | "replace";
  keepSecrets: boolean;
}

export interface Fix {
  mock: MockFile;
  secrets: Secret[];
}

interface Source {
  whole: Pick<MockResponse, "status" | "headers" | "body">;
  shape: Shape | undefined;
  secrets: Secret[];
}

type Json = NonNullable<MockResponse["body"]>;

function refuse(message: string): MockviaError {
  return new MockviaError([{ file: "", message }]);
}

async function fromGraphql(
  loaded: LoadedProject,
  mock: MockFile,
  response: MockResponse,
): Promise<Source> {
  const schema = await openProjectGraphql(loaded);
  const answer = graphqlAnswer(mock, response, schema);
  if ("finding" in answer) {
    throw refuse("GraphQL schema ไม่มี response นี้ให้ใช้");
  }
  const { shape } = answer;
  const { status } = response;
  const body = shape.sample() as Json;
  return {
    whole: { ...(status !== undefined && { status }), body },
    shape,
    secrets: [],
  };
}

async function fromOpenApi(
  loaded: LoadedProject,
  mock: MockFile,
  response: MockResponse,
): Promise<Source> {
  const search = findOperation(mock, await openProjectDocument(loaded));
  const api =
    "operation" in search
      ? documentedResponse(search.operation, response)?.body
      : undefined;
  if (!api) throw refuse("OpenAPI ไม่มี response นี้ให้ใช้");
  const { status } = response;
  return {
    whole: { ...(status !== undefined && { status }), ...sampleBody(api) },
    shape: api.shape,
    secrets: [],
  };
}

async function askRealApi(
  { folder, project }: LoadedProject,
  mock: MockFile,
  id: string,
): Promise<Exchange> {
  const api = await RealApi.open(folder, project);
  const { status: wanted = 200 } = mock.responses[id] as MockResponse;
  let reason = "ไม่มี matcher หรือ default ที่โยงมา จึงไม่รู้ว่าจะส่ง request แบบไหน";
  try {
    for (const matcher of sendersOf(mock, id)) {
      const answered = await api.ask(mock, matcher);
      if ("reason" in answered) {
        reason = answered.reason;
        continue;
      }
      const { exchange } = answered;
      const isSameClass =
        Math.floor(exchange.status / 100) === Math.floor(wanted / 100);
      if (isSameClass) return exchange;
      reason = `API จริงตอบ status ${exchange.status} แต่ mock ตอบ ${wanted} ให้ตรวจ request ตัวอย่าง`;
    }
  } finally {
    await api.close();
  }
  throw refuse(reason);
}

function fromAnswer(exchange: Exchange, hide: boolean): Source {
  const { response, secrets } = recordedResponse(exchange, { url: "", hide });
  const { body } = response;
  const read = typeof body === "string" ? readJson(body) : { value: body };
  const isJson = body !== undefined && read !== undefined;
  return {
    whole: response,
    shape: isJson ? jsonShape([read.value]) : undefined,
    secrets,
  };
}

function filledResponse(response: MockResponse, shape: Shape | undefined) {
  const body = mockBody(response);
  const isLossy =
    body.type === "json" &&
    body.isText &&
    readJson(String(response.body)) === undefined;
  if (body.type !== "json" || !shape || isLossy) {
    throw refuse(
      "เติม field ให้ไม่ได้ เพราะ body ไม่ใช่ JSON ที่แก้ได้ ให้ใช้ response จริงแทน",
    );
  }
  const { filled } = compare(body.value, shape);
  return {
    ...response,
    body: (body.isText ? JSON.stringify(filled) : filled) as Json,
  };
}

export async function proposeFix(
  loaded: LoadedProject,
  { mock: mockId, response: id, against, way, keepSecrets }: FixOptions,
): Promise<Fix> {
  const mock = loaded.mocks.find((item) => item.id === mockId);
  const response = mock?.responses[id];
  if (!mock || !response)
    throw refuse(`ไม่มี response "${id}" ใน mock "${mockId}"`);
  const { whole, shape, secrets } =
    against === "openapi"
      ? await (mock.graphql ? fromGraphql : fromOpenApi)(loaded, mock, response)
      : fromAnswer(await askRealApi(loaded, mock, id), !keepSecrets);
  const { status: _status, headers: _headers, body: _body, ...kept } = response;
  const next: MockResponse =
    way === "fill" ? filledResponse(response, shape) : { ...kept, ...whole };
  return {
    mock: { ...mock, responses: { ...mock.responses, [id]: next } },
    secrets,
  };
}
