import {
  type ApiDocument,
  locationOf,
  openApiDocument,
  openGraphql,
} from "@mockvia/importers";
import {
  type MockFile,
  type MockResponse,
  MockviaError,
  writtenMocks,
} from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import type { GraphQLSchema } from "graphql";
import { type Against, type Finding, unchecked } from "./check.js";
import { checkWithGraphql } from "./graphql-check.js";
import { checkWithRealApi, RealApi } from "./live-check.js";
import { checkWithOpenApi } from "./openapi-check.js";
import { type ResponseDrift, saveDrifts } from "./report.js";

export interface CheckOptions {
  against: Against;
  mock?: string | undefined;
  openapi?: string | undefined;
}

interface Checking extends CheckOptions {
  wanted: readonly MockFile[];
  signal?: AbortSignal;
}

export function openProjectDocument(
  { folder, project }: LoadedProject,
  openapi = project.openapi,
): Promise<ApiDocument> {
  if (openapi === undefined) {
    throw new MockviaError([
      { file: folder, message: "ให้ตั้งไฟล์หรือ URL ของ OpenAPI ก่อน" },
    ]);
  }
  return openApiDocument(locationOf(folder, openapi));
}

export function openProjectGraphql({
  folder,
  project: { graphql },
}: LoadedProject): Promise<GraphQLSchema> {
  if (graphql === undefined) {
    throw new MockviaError([
      { file: folder, message: "ให้ตั้งไฟล์หรือ URL ของ GraphQL schema ก่อน" },
    ]);
  }
  return openGraphql(locationOf(folder, graphql));
}

async function documentCheck(
  loaded: LoadedProject,
  wanted: readonly MockFile[],
  openapi: string | undefined,
): Promise<(mock: MockFile, response: MockResponse) => Finding> {
  const { graphql, openapi: own } = loaded.project;
  const isGraphqlOnly = !(openapi ?? own) && graphql !== undefined;
  const document = isGraphqlOnly
    ? undefined
    : await openProjectDocument(loaded, openapi);
  const schema =
    graphql !== undefined && wanted.some((mock) => mock.graphql)
      ? await openProjectGraphql(loaded)
      : undefined;
  return (mock, response) => {
    if (mock.graphql) {
      return schema
        ? checkWithGraphql(mock, response, schema)
        : unchecked("mock นี้เป็น GraphQL ให้ตั้งไฟล์หรือ URL ของ GraphQL schema ก่อน");
    }
    return document
      ? checkWithOpenApi(mock, response, document)
      : unchecked("ให้ตั้งไฟล์หรือ URL ของ OpenAPI ก่อน");
  };
}

type CheckOne = (mock: MockFile, id: string) => Finding | Promise<Finding>;

async function checkAll(
  mocks: readonly MockFile[],
  against: Against,
  checkOne: CheckOne,
  signal?: AbortSignal,
): Promise<ResponseDrift[]> {
  const drifts: ResponseDrift[] = [];
  for (const mock of mocks) {
    for (const [response, { resource }] of Object.entries(mock.responses)) {
      signal?.throwIfAborted();
      const finding = mock.websocket
        ? unchecked("ข้อความของ WebSocket ไม่มีเอกสารหรือคำตอบจริงให้เทียบ")
        : resource === undefined
          ? await checkOne(mock, response)
          : unchecked("response นี้ตอบจากข้อมูลใน resource ซึ่งเปลี่ยนได้ จึงไม่เทียบ");
      const checkedAt = new Date().toISOString();
      drifts.push({
        mock: mock.id,
        response,
        against,
        check: { ...finding, checkedAt },
      });
    }
  }
  return drifts;
}

async function check(
  loaded: LoadedProject,
  { against, openapi, wanted, signal }: Checking,
): Promise<{ drifts: ResponseDrift[]; isNews: boolean }> {
  const { folder, project, mocks } = loaded;
  let drifts: ResponseDrift[];
  if (against === "openapi") {
    const checkOne = await documentCheck(loaded, wanted, openapi);
    drifts = await checkAll(
      wanted,
      against,
      (mock, id) => checkOne(mock, mock.responses[id] as MockResponse),
      signal,
    );
  } else {
    const api = await RealApi.open(folder, project);
    try {
      drifts = await checkAll(
        wanted,
        against,
        (mock, id) => checkWithRealApi(mock, id, api),
        signal,
      );
    } finally {
      await api.close();
    }
  }
  signal?.throwIfAborted();
  return { drifts, isNews: await saveDrifts(folder, mocks, drifts) };
}

function comparableMocks(loaded: LoadedProject): MockFile[] {
  return writtenMocks(loaded).filter(({ websocket }) => !websocket);
}

export async function checkProject(
  loaded: LoadedProject,
  options: CheckOptions,
): Promise<ResponseDrift[]> {
  const { mock } = options;
  const wanted =
    mock === undefined
      ? comparableMocks(loaded)
      : loaded.mocks.filter(({ id }) => id === mock);
  return (await check(loaded, { ...options, wanted })).drifts;
}

export async function checkUnasked(
  loaded: LoadedProject,
  against: Against,
  signal: AbortSignal,
): Promise<boolean> {
  const wanted = comparableMocks(loaded).filter(
    ({ method, graphql }) =>
      against === "openapi" || method === "GET" || graphql?.type === "query",
  );
  return (await check(loaded, { against, wanted, signal })).isNews;
}
