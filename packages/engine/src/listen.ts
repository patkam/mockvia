import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { EngineError } from "./engine-error.js";

const host = "127.0.0.1";

export interface LocalServer {
  url: string;
  port: number;
  close(): Promise<void>;
}

export interface PortSetting {
  name: "port" | "controlPort";
  example: number;
}

function portError(
  error: unknown,
  port: number,
  { name, example }: PortSetting,
): unknown {
  const { code } = error as NodeJS.ErrnoException;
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
  return error;
}

export async function listenLocally(
  app: FastifyInstance,
  port: number,
  setting: PortSetting,
): Promise<LocalServer> {
  try {
    await app.listen({ host, port });
  } catch (error) {
    await app.close();
    throw portError(error, port, setting);
  }
  const address = app.server.address() as AddressInfo;
  return {
    url: `http://${host}:${address.port}`,
    port: address.port,
    close: () => app.close(),
  };
}
