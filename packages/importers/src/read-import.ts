import {
  endpointId,
  endpointKey,
  endpointText,
  freeId,
  type MockFile,
  MockviaError,
  parseMock,
} from "@mockvia/schema";
import { type ImportProblem, readDocument } from "./api-document.js";
import { mocksOfDocument } from "./api-mocks.js";
import {
  type GraphqlChoices,
  type GraphqlSummary,
  mocksOfGraphql,
} from "./graphql-mocks.js";
import { type HarChoices, type HarSummary, mocksOfHar } from "./har.js";
import { nameOfSource, openSource, type SourceKind } from "./open-source.js";
import { mocksOfCollection } from "./postman.js";

export interface ImportedMock {
  mock: MockFile;
  replaces: string | null;
  notes: string[];
}

export interface ImportPreview {
  kind: SourceKind;
  title: string;
  basePath: string;
  usesBasePath: boolean;
  mocks: ImportedMock[];
  problems: ImportProblem[];
  har: HarSummary | null;
  graphql: GraphqlSummary | null;
}

export interface ImportOptions {
  mocks: readonly MockFile[];
  usesBasePath?: boolean | undefined;
  targetPath?: string;
  har?: HarChoices | undefined;
  graphql?: GraphqlChoices | undefined;
}

function problemOf(mock: MockFile): string | undefined {
  try {
    parseMock(`${mock.id}.yaml`, JSON.stringify(mock));
    return undefined;
  } catch (error) {
    if (!(error instanceof MockviaError)) throw error;
    return error.diagnostics[0]?.message;
  }
}

export async function readImport(
  location: string,
  { mocks, usesBasePath, targetPath = "", har, graphql }: ImportOptions,
): Promise<ImportPreview> {
  const source = await openSource(location);
  const usesBase = (basePath: string) =>
    usesBasePath ?? (basePath !== "" && basePath !== targetPath);
  const readApi = () => {
    const document = readDocument(source);
    const { title, basePath } = document;
    return {
      title,
      basePath,
      ...mocksOfDocument(document, usesBase(basePath)),
    };
  };
  const none = { summary: null, graphql: null };
  const read = () => {
    if (source.schema) {
      const title = nameOfSource(location);
      const read = mocksOfGraphql(source.schema, graphql);
      return { ...none, title, basePath: "", ...read };
    }
    if (source.kind === "postman") {
      return { ...none, ...mocksOfCollection(source.content, usesBase) };
    }
    return source.kind === "har"
      ? mocksOfHar(source.content, har).then((read) => ({ ...none, ...read }))
      : { ...none, ...readApi() };
  };
  const {
    title,
    basePath,
    drafts,
    problems,
    summary,
    graphql: chosen,
  } = await read();

  const existing = new Map(mocks.map((mock) => [endpointKey(mock), mock]));
  const takenIds = mocks.map(({ id }) => id);
  const imported = new Map<string, ImportedMock>();
  const failed = [...problems];
  for (const { mock: draft, notes } of drafts) {
    const key = endpointKey(draft);
    const place = endpointText(draft);
    if (imported.has(key)) {
      failed.push({ place, message: "มี endpoint นี้ซ้ำในไฟล์ จึงใช้ตัวแรก" });
      continue;
    }
    const old = existing.get(key);
    const id = old?.id ?? freeId(endpointId(draft), takenIds);
    const mock: MockFile = {
      id,
      ...draft,
      ...(old?.order !== undefined && { order: old.order }),
    };
    const problem = problemOf(mock);
    if (problem !== undefined) {
      failed.push({ place, message: problem });
      continue;
    }
    takenIds.push(id);
    imported.set(key, { mock, replaces: old?.id ?? null, notes });
  }
  return {
    kind: source.kind,
    title,
    basePath,
    usesBasePath: usesBase(basePath),
    mocks: [...imported.values()],
    problems: failed,
    har: summary,
    graphql: chosen,
  };
}
