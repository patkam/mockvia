import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { EngineError } from "./engine-error.js";

export const localHost = "127.0.0.1";

const loopback = /^(localhost|127(\.\d{1,3}){3}|::1)$/i;
const everyAddress = new Set(["0.0.0.0", "::"]);

export interface LocalServer {
  url: string;
  port: number;
  host: string;
  close(): Promise<void>;
}

export interface PortSetting {
  name: "port" | "controlPort";
  example: number;
}

export function isLoopback(host: string): boolean {
  return loopback.test(host);
}

export function isEveryAddress(host: string): boolean {
  return everyAddress.has(host);
}

export function urlOf(host: string, port: number): string {
  const reachable = isEveryAddress(host) ? localHost : host;
  const name = reachable.includes(":") ? `[${reachable}]` : reachable;
  return `http://${name}:${port}`;
}

function listenError(
  error: unknown,
  { host, port }: { host: string; port: number },
  { name, example }: PortSetting,
): unknown {
  const { code = "" } = error as NodeJS.ErrnoException;
  const advice = `เปลี่ยน ${name} ใน mockvia.yaml`;
  if (code === "EADDRINUSE") {
    return new EngineError(
      "PORT_IN_USE",
      `port ${port} ถูกโปรแกรมอื่นใช้อยู่ ให้ปิดโปรแกรมนั้นหรือ${advice}`,
    );
  }
  if (code === "EACCES") {
    return new EngineError(
      "PORT_NOT_ALLOWED",
      `ระบบไม่ให้ใช้ port ${port} ให้${advice} เช่น ${example}`,
    );
  }
  if (/^(EADDRNOTAVAIL|ENOTFOUND|EAI_\w+|EINVAL)$/.test(code)) {
    return new EngineError(
      "HOST_NOT_AVAILABLE",
      `เปิดที่ host ${host} ไม่ได้ เพราะไม่ใช่ที่อยู่ของเครื่องนี้ ให้ใช้ 0.0.0.0 เพื่อรับจากทุกเครื่อง หรือ 127.0.0.1 เพื่อใช้ในเครื่องนี้`,
    );
  }
  return error;
}

export async function listenOn(
  app: FastifyInstance,
  { host = localHost, port }: { host?: string | undefined; port: number },
  setting: PortSetting,
): Promise<LocalServer> {
  try {
    await app.listen({ host, port });
  } catch (error) {
    await app.close();
    throw listenError(error, { host, port }, setting);
  }
  const address = app.server.address() as AddressInfo;
  return {
    url: urlOf(host, address.port),
    port: address.port,
    host,
    close: () => app.close(),
  };
}
