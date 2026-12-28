import { corsSchema, hostSchema, type ProjectFile } from "@mockvia/schema";
import { refuse, type Terminal } from "./command.js";

type Env = Terminal["env"];

export const gitTokenName = "MOCKVIA_GIT_TOKEN";

const secretNames = ["MOCKVIA_TOKEN", "MOCKVIA_MOCK_TOKEN", gitTokenName];
const shortestToken = 16;

export function takeEnv(env: NodeJS.ProcessEnv): Env {
  const taken = { ...env };
  for (const name of secretNames) delete env[name];
  return taken;
}

export const envNameOf = (option: string) =>
  `MOCKVIA_${option.toUpperCase().replaceAll("-", "_")}`;

export class Settings {
  readonly #values: Readonly<Record<string, string | boolean | undefined>>;
  readonly #env: Env;

  constructor(
    values: Readonly<Record<string, string | boolean | undefined>>,
    env: Env,
  ) {
    this.#values = values;
    this.#env = env;
  }

  text(option: string): string | undefined {
    const given = this.#values[option];
    const text =
      typeof given === "string" ? given : this.#env[envNameOf(option)];
    return text?.trim() || undefined;
  }

  port(option: string): number | undefined {
    const text = this.text(option);
    if (text === undefined) return undefined;
    if (!/^\d{1,5}$/.test(text) || Number(text) > 65535) {
      throw this.#wrong(option, "ต้องเป็นเลข 0 ถึง 65535");
    }
    return Number(text);
  }

  isOn(option: string): boolean {
    if (this.#values[option] === true) return true;
    const text = this.text(option)?.toLowerCase() ?? "false";
    if (["true", "1"].includes(text)) return true;
    if (["false", "0"].includes(text)) return false;
    throw this.#wrong(option, "ต้องเป็น true หรือ false");
  }

  host(): string | undefined {
    const text = this.text("host");
    if (text === undefined) return undefined;
    const { error } = hostSchema.safeParse(text);
    if (error) throw this.#wrong("host", error.issues[0]?.message);
    return text;
  }

  token(option: string): string | undefined {
    const text = this.text(option);
    if (text === undefined) return undefined;
    if (text.length < shortestToken || !/^[!-~]+$/.test(text)) {
      throw this.#wrong(
        option,
        `ต้องมีอย่างน้อย ${shortestToken} ตัวอักษร ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และเครื่องหมาย ไม่มีเว้นวรรค`,
      );
    }
    return text;
  }

  cors(): ProjectFile["cors"] {
    const text = this.text("cors");
    if (text === undefined) return undefined;
    if (text === "true" || text === "false") return text === "true";
    const origins = text.split(",").map((origin) => origin.trim());
    const { error } = corsSchema.safeParse(origins);
    if (error) {
      throw this.#wrong(
        "cors",
        "ต้องเป็น true, false หรือ origin คั่นด้วย , เช่น https://app.example.com,http://localhost:5173",
      );
    }
    return origins;
  }

  url(option: string): string | undefined {
    const text = this.text(option);
    if (text === undefined) return undefined;
    if (!/^https?:\/\//i.test(text) || !URL.canParse(text)) {
      throw this.#wrong(option, "ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://");
    }
    return text.replace(/\/+$/, "");
  }

  #wrong(option: string, problem = "ค่านี้ใช้ไม่ได้") {
    return refuse(`--${option} หรือ ${envNameOf(option)} ${problem}`);
  }
}
