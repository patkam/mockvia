import { realpath } from "node:fs/promises";
import {
  type ControlClient,
  ControlError,
  type Health,
} from "@mockvia/control-client";
import { messageOf, refuse } from "./problems.js";

export type Found =
  | { client: ControlClient; health: Health }
  | { client?: undefined; missing: string };

export interface RunningOptions {
  folder: string;
  connect(): Promise<ControlClient>;
  isChosen?: boolean | undefined;
}

const realPath = (path: string) => realpath(path).catch(() => path);

export class RunningServer {
  readonly #options: RunningOptions;

  constructor(options: RunningOptions) {
    this.#options = options;
  }

  async find(session?: string): Promise<Found> {
    const { folder, connect, isChosen = false } = this.#options;
    const client = await connect();
    let health: Health;
    try {
      health = await client.health();
    } catch (error) {
      if (!(error instanceof ControlError)) throw error;
      return { missing: error.message };
    }
    const isSame =
      isChosen || (await realPath(health.folder)) === (await realPath(folder));
    if (!isSame) {
      return {
        missing: `${client.url} เป็นของ project อื่น (${health.folder}) ให้หยุด project นั้นแล้วเริ่ม project นี้ หรือเปลี่ยน port และ controlPort ใน mockvia.yaml`,
      };
    }
    return {
      client: session === undefined ? client : client.withSession(session),
      health,
    };
  }

  async client(session?: string): Promise<ControlClient> {
    const found = await this.find(session);
    if (!found.client) throw refuse(found.missing);
    return found.client;
  }

  async takeChanges(): Promise<string> {
    try {
      const found = await this.find();
      if (!found.client) return `ยังไม่มีผลกับ mock server: ${found.missing}`;
      await found.client.reload();
      return `mock server ที่ ${found.health.url} ใช้ไฟล์ใหม่แล้ว`;
    } catch (error) {
      const reason = messageOf(error, this.#options.folder);
      return `บันทึกไฟล์แล้ว แต่ mock server ยังไม่ใช้ไฟล์ใหม่: ${reason}`;
    }
  }
}
