import type { IncomingMessage } from "node:http";
import type { FastifyReply, FastifyRequest } from "fastify";
import { allowsOrigin } from "./cors.js";
import type { MockEngine } from "./engine.js";
import type { HeaderList } from "./response.js";

export const matchHeaderName = "X-Mockvia-Match";

export function headerPairs({
  rawHeaders,
}: IncomingMessage): [string, string][] {
  return rawHeaders.flatMap((name, index) =>
    index % 2 === 0 ? [[name, rawHeaders[index + 1] as string]] : [],
  );
}

export function sentHeaders(reply: FastifyReply): HeaderList {
  return Object.entries(reply.getHeaders()).map(([name, value]) => [
    name,
    Array.isArray(value) ? value.map(String) : String(value),
  ]);
}

export function applyHeaders(
  engine: MockEngine,
  request: FastifyRequest,
  reply: FastifyReply,
  { headers, matched }: { headers: HeaderList; matched: string },
): void {
  for (const [name, value] of headers) reply.header(name, value);
  const { matchHeader: showMatch = true } = engine.project;
  if (showMatch) reply.header(matchHeaderName, matched);
  const exposed = "access-control-expose-headers";
  if (
    allowsOrigin(engine.project, request.headers.origin) &&
    !reply.hasHeader(exposed)
  ) {
    const names = headers.map(([name]) => name);
    if (showMatch) names.push(matchHeaderName);
    if (names.length > 0) reply.header(exposed, [...new Set(names)].join(", "));
  }
}
