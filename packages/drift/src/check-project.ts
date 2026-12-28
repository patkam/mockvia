import {
  type ApiDocument,
  locationOf,
  openApiDocument,
} from "@mockvia/importers";
import {
  type MockFile,
  type MockResponse,
  MockviaError,
  writtenMocks,
} from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";
import { type Against, type Finding, unchecked } from "./check.js";
import { checkWithRealApi, RealApi } from "./live-check.js";
import { checkWithOpenApi } from "./openapi-check.js";
import {
  type ResponseDrift,
  readReport,
  withDrifts,
  writeReport,
} from "./report.js";

export interface CheckOptions {
  against: Against;
  mock?: string | undefined;
  openapi?: string | undefined;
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

type CheckOne = (mock: MockFile, id: string) => Finding | Promise<Finding>;

async function checkAll(
  mocks: readonly MockFile[],
  against: Against,
  checkOne: CheckOne,
): Promise<ResponseDrift[]> {
  const drifts: ResponseDrift[] = [];
  for (const mock of mocks) {
    for (const [response, { resource }] of Object.entries(mock.responses)) {
      const finding =
        resource === undefined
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

export async function checkProject(
  loaded: LoadedProject,
  { against, mock: only, openapi }: CheckOptions,
): Promise<ResponseDrift[]> {
  const { folder, project, mocks } = loaded;
  const wanted =
    only === undefined
      ? writtenMocks(loaded)
      : mocks.filter(({ id }) => id === only);
  let drifts: ResponseDrift[];
  if (against === "openapi") {
    const document = await openProjectDocument(loaded, openapi);
    drifts = await checkAll(wanted, against, (mock, id) =>
      checkWithOpenApi(mock, mock.responses[id] as MockResponse, document),
    );
  } else {
    const api = await RealApi.open(folder, project);
    try {
      drifts = await checkAll(wanted, against, (mock, id) =>
        checkWithRealApi(mock, id, api),
      );
    } finally {
      await api.close();
    }
  }
  await writeReport(
    folder,
    withDrifts(await readReport(folder), mocks, drifts),
  );
  return drifts;
}
