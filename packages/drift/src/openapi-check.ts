import type {
  ApiDocument,
  ApiOperation,
  ApiResponse,
} from "@mockvia/importers";
import type { MockFile, MockResponse } from "@mockvia/schema";
import {
  bodylessStatuses,
  type Finding,
  faultFinding,
  found,
  stale,
  unchecked,
} from "./check.js";
import { compare, kindsText } from "./compare.js";
import { mockBody } from "./mock-body.js";

const isParam = (segment: string | undefined) => segment?.startsWith(":");

function closeness(mockUrl: string, apiUrl: string): number | undefined {
  const mine = mockUrl.split("/");
  const theirs = apiUrl.split("/");
  if (mine.length !== theirs.length || mine.at(-1) === "*") return undefined;
  let score = 0;
  for (const [index, segment] of mine.entries()) {
    const other = theirs[index];
    if (isParam(other)) score += isParam(segment) ? 1 : 0;
    else if (segment === other) score += 1;
    else return undefined;
  }
  return score;
}

function closenessOf(
  { url }: MockFile,
  operation: ApiOperation,
): number | undefined {
  const scores = [operation.url, operation.urlWithBase].flatMap((api) => {
    if (typeof url === "string" && typeof api === "string") {
      return closeness(url, api) ?? [];
    }
    return JSON.stringify(url) === JSON.stringify(api) ? 0 : [];
  });
  return scores.length > 0 ? Math.max(...scores) : undefined;
}

export type FoundOperation = { operation: ApiOperation } | { finding: Finding };

export function findOperation(
  mock: MockFile,
  { operations }: ApiDocument,
): FoundOperation {
  const { method, url } = mock;
  if (method === "ANY") {
    return {
      finding: unchecked("mock นี้รับทุก method จึงไม่รู้ว่าจะเทียบกับตัวไหน"),
    };
  }
  const near = operations
    .flatMap((operation) => {
      const score = closenessOf(mock, operation);
      return score === undefined ? [] : [{ operation, score }];
    })
    .sort((left, right) => right.score - left.score);
  const best = near.find(({ operation }) => operation.method === method);
  if (best) return { operation: best.operation };
  if (typeof url !== "string" || url.endsWith("/*")) {
    return {
      finding: unchecked("URL แบบ regex หรือ * เทียบกับ path ใน OpenAPI ไม่ได้"),
    };
  }
  return {
    finding: stale(
      near.length > 0
        ? `OpenAPI ไม่มี method ${method} ที่ ${url} แล้ว`
        : `OpenAPI ไม่มี path ${url} แล้ว`,
    ),
  };
}

export function documentedResponse(
  { responses }: ApiOperation,
  { status = 200 }: MockResponse,
): ApiResponse | undefined {
  const range = `${String(status)[0]}XX`;
  return (
    responses.find(({ key }) => key === String(status)) ??
    responses.find(({ key }) => key.toUpperCase() === range) ??
    responses.find(({ key }) => key === "default")
  );
}

export function checkWithOpenApi(
  mock: MockFile,
  response: MockResponse,
  document: ApiDocument,
): Finding {
  const search = findOperation(mock, document);
  if ("finding" in search) return search.finding;
  const fault = faultFinding(response);
  if (fault) return fault;
  const { status = 200 } = response;
  const documented = documentedResponse(search.operation, response);
  if (!documented) {
    return unchecked(`OpenAPI ไม่ได้ระบุ status ${status} ของ endpoint นี้`);
  }
  if (bodylessStatuses.has(status)) return found([]);
  const body = mockBody(response);
  const { body: api } = documented;
  if (!api) {
    return body.type === "none"
      ? found([])
      : unchecked(`OpenAPI ไม่ได้ระบุ body ของ status ${status}`);
  }
  if (!api.isJson || !api.shape) {
    return unchecked(`OpenAPI ไม่ได้ระบุโครง JSON ของ status ${status}`);
  }
  if (body.type === "json") {
    return found(compare(body.value, api.shape).changes);
  }
  const real = kindsText(api.shape.variants());
  return body.type === "text" && real.includes("string")
    ? found([])
    : found([{ kind: "type", path: "", mock: body.type, real }]);
}
