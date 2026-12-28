import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  decodeBody,
  ForwardError,
  type ForwardedReply,
  type Forwarder,
  fillHeaders,
  type HeaderPairs,
  missingVariables,
  mostRecordedBytes,
  readEnv,
} from "@mockvia/proxy";
import type { ProjectFile } from "@mockvia/schema";
import type { FastifyReply, FastifyRequest } from "fastify";
import { type MatchResult, type MockEngine, matchHeader } from "./engine.js";
import { EngineError } from "./engine-error.js";
import { applyHeaders, headerPairs, sentHeaders } from "./http-headers.js";
import type { RequestBody } from "./request-body.js";
import type { ReceivedBody } from "./request-log.js";
import { errorResponse, type HeaderList } from "./response.js";
import { sessionIn, withoutOwnHeaders } from "./session-name.js";

type Proxy = NonNullable<ProjectFile["proxy"]>;

interface Forwarding {
  engine: MockEngine;
  forwarder: Forwarder;
  proxy: Proxy;
  match: MatchResult;
  request: FastifyRequest;
  reply: FastifyReply;
  body: RequestBody;
}

const ownHosts = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/;

function isOwnAddress(target: string, { raw }: FastifyRequest): boolean {
  const { hostname, port, protocol } = new URL(target);
  const targetPort = Number(port || (protocol === "https:" ? 443 : 80));
  return ownHosts.test(hostname) && targetPort === raw.socket.localPort;
}

async function sendOn(
  { engine, forwarder, proxy, request, body }: Forwarding,
  fresh: boolean,
  signal: AbortSignal,
): Promise<ForwardedReply> {
  const { target, headers = {} } = proxy;
  if (isOwnAddress(target, request)) {
    throw new EngineError(
      "PROXY_FAILED",
      `URL ของ API จริง ${target} คือ mock server ตัวนี้เอง ให้ใส่ที่อยู่ของ API จริง`,
    );
  }
  const env = await readEnv(engine.folder);
  const missing = missingVariables(headers, env);
  if (missing.length > 0) {
    throw new EngineError(
      "PROXY_FAILED",
      `ยังไม่มีค่าของ ${missing.join(", ")} ที่ต้องส่งไป API จริง ให้ใส่ในไฟล์ .env ของ project`,
    );
  }
  try {
    return await forwarder.send(
      {
        method: request.method,
        url: request.originalUrl,
        headers: withoutOwnHeaders(headerPairs(request.raw)),
        body: body.toSend,
      },
      { target, headers: fillHeaders(headers, env), fresh, signal },
    );
  } catch (error) {
    if (!(error instanceof ForwardError)) throw error;
    throw new EngineError(
      "PROXY_FAILED",
      `ส่งต่อไป ${target} ไม่ได้ (${error.reason}) ให้ตรวจ URL และการเชื่อมต่อกับ API จริง`,
    );
  }
}

function toHeaderList(
  headers: Readonly<HeaderPairs>,
  { engine, reply }: Forwarding,
): HeaderList {
  const { cors = true } = engine.project;
  const list = new Map<string, HeaderList[number]>();
  const add = (name: string, value: string) => {
    const [, before] = list.get(name.toLowerCase()) ?? [];
    list.set(name.toLowerCase(), [
      name,
      before === undefined ? value : [before, value].flat(),
    ]);
  };
  const vary = reply.getHeader("vary");
  if (vary !== undefined) add("vary", String(vary));
  for (const [name, value] of headers) {
    if (!cors || !/^access-control-/i.test(name)) add(name, value);
  }
  return [...list.values()];
}

class KeptBody extends Transform {
  readonly #chunks: Uint8Array[] = [];
  #size = 0;

  constructor() {
    super({
      transform: (chunk: Uint8Array, _encoding, done) => {
        const room = mostRecordedBytes + 1 - this.#size;
        if (room > 0) this.#chunks.push(chunk.subarray(0, room));
        this.#size += chunk.byteLength;
        done(null, chunk);
      },
    });
  }

  get kept(): ReceivedBody {
    return { bytes: Buffer.concat(this.#chunks), size: this.#size };
  }
}

export async function answerByForwarding(
  forwarding: Forwarding,
): Promise<void> {
  const { engine, match, request, reply, body } = forwarding;
  const started = performance.now();
  const { method, originalUrl: url } = request;
  const session = sessionIn(request.headers);
  engine.use(session);
  const isRecorded = engine.records(url);
  const matched = matchHeader(match, true);
  const leaving = new AbortController();
  reply.raw.once("close", () => {
    if (!reply.raw.writableFinished) leaving.abort();
  });
  const log = (status: number, text: string | undefined, warnings: string[]) =>
    engine.log.add(
      {
        method,
        url,
        session,
        headers: headerPairs(request.raw),
        body: body.bytes,
        bodySize: body.size,
      },
      {
        status,
        body: text,
        headers: sentHeaders(reply),
        fault: undefined,
        stateChange: undefined,
        warnings,
        match,
        forwarded: true,
      },
    );
  const durationMs = () => Math.round(performance.now() - started);

  let real: ForwardedReply;
  try {
    real = await sendOn(forwarding, isRecorded, leaving.signal);
  } catch (error) {
    if (!(error instanceof EngineError)) throw error;
    const failed = errorResponse(error);
    applyHeaders(engine, request, reply, { ...failed, matched });
    const id = log(failed.status, failed.body, [error.message]);
    const closedByClient = leaving.signal.aborted;
    if (closedByClient) reply.hijack();
    else await reply.code(failed.status).send(failed.body);
    engine.log.finish(id, { durationMs: durationMs(), closedByClient });
    return;
  }

  applyHeaders(engine, request, reply, {
    headers: toHeaderList(real.headers, forwarding),
    matched,
  });
  const id = log(real.status, undefined, []);
  const through = new KeptBody();
  let isCut = false;
  real.body.once("error", () => {
    isCut = !leaving.signal.aborted;
  });
  const { raw } = reply;
  for (const [name, value] of sentHeaders(reply)) raw.setHeader(name, value);
  reply.hijack();
  raw.statusCode = real.status;
  raw.flushHeaders();
  const isWhole = await pipeline(real.body, through, raw).then(
    () => true,
    () => false,
  );
  const { bytes, size } = through.kept;
  const decoded = await decodeBody(bytes, real.headers);
  if (isWhole && isRecorded) {
    await engine.recorder.add({
      method,
      url,
      requestType: request.headers["content-type"] ?? "",
      requestBody: body.bytes,
      status: real.status,
      headers: real.headers,
      body: bytes,
      mock: match.mock,
    });
  }
  engine.log.finish(id, {
    durationMs: durationMs(),
    closedByClient: leaving.signal.aborted && !isCut,
    warnings: isCut ? ["API จริงตัดการเชื่อมต่อก่อนส่ง response ครบ"] : [],
    forwarded: {
      request: { bytes: body.bytes, size: body.size },
      response: {
        bytes: Buffer.from("text" in decoded ? decoded.text : ""),
        size,
      },
    },
  });
}
