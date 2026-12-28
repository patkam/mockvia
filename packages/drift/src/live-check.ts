import {
  decodeBody,
  type Exchange,
  ForwardError,
  Forwarder,
  headersToSend,
  mostRecordedBytes,
} from "@mockvia/proxy";
import {
  defaultPort,
  type Matcher,
  type MockFile,
  type MockResponse,
  MockviaError,
  type ProjectFile,
  type ReadGraphql,
  readGraphql,
} from "@mockvia/schema";
import {
  bodylessStatuses,
  type Finding,
  faultFinding,
  found,
  stale,
  unchecked,
} from "./check.js";
import { compare } from "./compare.js";
import { askedOf } from "./graphql-check.js";
import { jsonShape } from "./json-shape.js";
import { type MockBody, mockBody } from "./mock-body.js";
import { type SampleRequest, sampleRequest } from "./sample-request.js";

export type Answered = { exchange: Exchange } | { reason: string };

const longestAnswerMs = 30_000;
const mostSilentAnswers = 3;
const ownHosts = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/;

function refuse(folder: string, message: string): MockviaError {
  return new MockviaError([{ file: folder, message }]);
}

function isOwnServer(target: string, { port = defaultPort }: ProjectFile) {
  const { hostname, port: given, protocol } = new URL(target);
  const targetPort = Number(given || (protocol === "https:" ? 443 : 80));
  return ownHosts.test(hostname) && targetPort === port;
}

async function readAll(body: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    chunks.push(chunk);
    size += chunk.byteLength;
    if (size > mostRecordedBytes) break;
  }
  return Buffer.concat(chunks);
}

export class RealApi {
  readonly #forwarder = new Forwarder();
  readonly #target: string;
  readonly #headers: Record<string, string>;

  #silent = 0;
  #lastFailure = "";

  private constructor(target: string, headers: Record<string, string>) {
    this.#target = target;
    this.#headers = headers;
  }

  static async open(folder: string, project: ProjectFile): Promise<RealApi> {
    const { proxy } = project;
    if (!proxy) throw refuse(folder, "ให้ใส่ URL ของ API จริงก่อน");
    if (isOwnServer(proxy.target, project)) {
      throw refuse(
        folder,
        `URL ของ API จริง ${proxy.target} คือ mock server ตัวนี้เอง ให้ใส่ที่อยู่ของ API จริง`,
      );
    }
    const { headers, missing } = await headersToSend(folder, proxy.headers);
    if (missing.length > 0) {
      throw refuse(
        folder,
        `ยังไม่มีค่าของ ${missing.join(", ")} ที่ต้องส่งไป API จริง ให้ใส่ในไฟล์ .env ของ project`,
      );
    }
    return new RealApi(proxy.target, headers);
  }

  async ask(mock: MockFile, matcher: Matcher | undefined): Promise<Answered> {
    const { method, check, graphql } = mock;
    if (method === "ANY") {
      return { reason: "mock นี้รับทุก method จึงไม่รู้ว่าจะส่งแบบไหน" };
    }
    const isRead = method === "GET" || graphql?.type === "query";
    if (!isRead && !check?.send) {
      return {
        reason: `ไม่ได้ส่ง ${method} ไป API จริง เพราะอาจเปลี่ยนข้อมูลจริง เปิดได้ทีละ mock`,
      };
    }
    const sampled = sampleRequest(mock, matcher);
    return "reason" in sampled
      ? sampled
      : this.#send(sampled.request, method as Exchange["method"]);
  }

  close(): Promise<void> {
    return this.#forwarder.close();
  }

  async #send(
    { url, headers, body }: SampleRequest,
    method: Exchange["method"],
  ): Promise<Answered> {
    if (this.#silent >= mostSilentAnswers) return { reason: this.#lastFailure };
    try {
      const reply = await this.#forwarder.send(
        { method, url, headers, body: Buffer.from(body) },
        {
          target: this.#target,
          headers: this.#headers,
          signal: AbortSignal.timeout(longestAnswerMs),
        },
      );
      this.#silent = 0;
      const decoded = await decodeBody(
        await readAll(reply.body),
        reply.headers,
      );
      if ("problem" in decoded) {
        return {
          reason:
            decoded.problem === "binary"
              ? "คำตอบจาก API จริงไม่ใช่ข้อความ"
              : "คำตอบจาก API จริงใหญ่เกิน 2 MB",
        };
      }
      const [path = "", search = ""] = url.split(/\?(.*)/s);
      return {
        exchange: {
          method,
          path,
          search,
          requestType: "",
          requestBody: "",
          status: reply.status,
          headers: reply.headers,
          body: decoded.text,
        },
      };
    } catch (error) {
      const reason =
        error instanceof ForwardError ? error.reason : (error as Error).message;
      this.#silent += 1;
      this.#lastFailure = `ต่อ API จริงไม่ได้ (${reason})`;
      return { reason: this.#lastFailure };
    }
  }
}

export function sendersOf(
  { default: fallback, matchers = [] }: MockFile,
  response: string,
): (Matcher | undefined)[] {
  return [
    ...matchers.filter((matcher) => matcher.response === response),
    ...(fallback === response ? [undefined] : []),
  ];
}

export function parsedBody({ body }: Exchange): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(body) };
  } catch {
    return undefined;
  }
}

const isOk = (status: number) => status >= 200 && status < 300;

interface GraphqlAnswer {
  errors?: { message?: unknown }[];
}

function errorIn(real: unknown, mock: MockBody): string | undefined {
  const errorsOf = (value: unknown) => {
    const { errors } = (value ?? {}) as GraphqlAnswer;
    return Array.isArray(errors) ? errors : [];
  };
  const isExpected = mock.type === "json" && errorsOf(mock.value).length > 0;
  const [first] = errorsOf(real);
  return first && !isExpected ? String(first.message) : undefined;
}

export function compareWithAnswer(
  response: MockResponse,
  exchange: Exchange,
  read?: ReadGraphql,
): Finding {
  const { status = 200 } = response;
  if (exchange.status !== status) {
    return isOk(status) && isOk(exchange.status)
      ? stale(`API จริงตอบ status ${exchange.status} แต่ mock ตอบ ${status}`)
      : unchecked(
          `API จริงตอบ status ${exchange.status} แต่ mock ตอบ ${status} ให้ตรวจ request ตัวอย่าง`,
        );
  }
  if (bodylessStatuses.has(status)) return found([]);
  const body = mockBody(response);
  const real = parsedBody(exchange);
  const failure = read && real ? errorIn(real.value, body) : undefined;
  if (failure !== undefined) {
    return unchecked(
      `API จริงตอบ errors: ${failure} ให้ตรวจ query และ variables ตัวอย่าง`,
    );
  }
  if (body.type === "json" && real) {
    return found(
      compare(askedOf(read, body.value), jsonShape([real.value])).changes,
    );
  }
  const realType = real ? "json" : exchange.body === "" ? "none" : "text";
  return body.type === realType
    ? found([])
    : found([{ kind: "type", path: "", mock: body.type, real: realType }]);
}

function sampleRead(
  { graphql, check }: MockFile,
  matcher: Matcher | undefined,
): ReadGraphql | undefined {
  return graphql && readGraphql(matcher?.check?.body ?? check?.body);
}

function combine(findings: readonly Finding[]): Finding {
  const of = (result: Finding["result"]) =>
    findings.find((finding) => finding.result === result);
  return of("changed") ?? of("same") ?? (of("unchecked") as Finding);
}

export async function checkWithRealApi(
  mock: MockFile,
  id: string,
  api: RealApi,
): Promise<Finding> {
  const response = mock.responses[id] as MockResponse;
  const fault = faultFinding(response);
  if (fault) return fault;
  const senders = sendersOf(mock, id);
  if (senders.length === 0) {
    return unchecked(
      "ไม่มี matcher หรือ default ที่โยงมา จึงไม่รู้ว่าจะส่ง request แบบไหน",
    );
  }
  const findings: Finding[] = [];
  for (const matcher of senders) {
    const answered = await api.ask(mock, matcher);
    findings.push(
      "reason" in answered
        ? unchecked(answered.reason)
        : compareWithAnswer(
            response,
            answered.exchange,
            sampleRead(mock, matcher),
          ),
    );
  }
  return combine(findings);
}
