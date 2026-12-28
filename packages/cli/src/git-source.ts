import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { EngineError } from "@mockvia/engine";
import { refuse } from "./command.js";
import { gitTokenName } from "./settings.js";

const run = promisify(execFile);
const longestPullMs = 2 * 60 * 1000;

export interface GitOptions {
  url: string;
  branch?: string | undefined;
  folder?: string | undefined;
  token?: string | undefined;
}

export interface GitSource {
  folder: string;
  readonly commit: string;
  pull(): Promise<void>;
  remove(): Promise<void>;
}

function checkUrl(url: string): void {
  if (url.startsWith("-")) throw refuse(`URL ของ git ผิด: ${url}`);
  if (!/^https?:/i.test(url)) return;
  if (!URL.canParse(url)) throw refuse(`URL ของ git ผิด: ${url}`);
  const { username, password } = new URL(url);
  if (`${username}${password}` === "") return;
  throw refuse(
    `ห้ามใส่ชื่อผู้ใช้หรือรหัสผ่านใน URL ของ git ให้ใส่ token ใน ${gitTokenName}`,
  );
}

function signedIn({ url, token }: GitOptions): Record<string, string> {
  if (token === undefined) return {};
  if (!/^https?:/i.test(url)) {
    throw refuse(`${gitTokenName} ใช้กับ URL ที่ขึ้นต้นด้วย https:// เท่านั้น`);
  }
  const user = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `http.${new URL(url).origin}/.extraHeader`,
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${user}`,
  };
}

function reasonOf(error: unknown): string {
  const { code, killed, stderr, message } = error as Error & {
    code?: unknown;
    killed?: boolean;
    stderr?: string;
  };
  if (code === "ENOENT") return "ไม่พบคำสั่ง git ให้ติดตั้ง git ก่อน";
  if (killed) return "ใช้เวลานานเกินไป";
  return stderr?.trim() || message;
}

export async function openGit(options: GitOptions): Promise<GitSource> {
  const { url, branch, folder = "." } = options;
  checkUrl(url);
  const env = {
    GIT_SSH_COMMAND: "ssh -o BatchMode=yes",
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    ...signedIn(options),
  };
  const root = await mkdtemp(join(tmpdir(), "mockvia-git-"));
  const project = resolve(root, folder);
  const remove = () =>
    rm(root, { recursive: true, force: true, maxRetries: 5 });
  const git = async (...args: string[]) => {
    const { stdout } = await run("git", args, {
      cwd: root,
      env,
      timeout: longestPullMs,
    });
    return stdout.trim();
  };
  let commit = "";
  const pull = async () => {
    const wanted = branch === undefined ? "HEAD" : `refs/heads/${branch}`;
    try {
      await git(
        "fetch",
        "--quiet",
        "--depth=1",
        "--no-tags",
        "--",
        url,
        wanted,
      );
      await git("checkout", "--quiet", "--force", "--detach", "FETCH_HEAD");
      commit = await git("rev-parse", "HEAD");
    } catch (error) {
      throw new EngineError(
        "SOURCE_UNAVAILABLE",
        `ดึง project จาก ${url} ไม่ได้: ${reasonOf(error)}`,
      );
    }
  };
  try {
    const inside = relative(root, project);
    if (inside.startsWith("..") || isAbsolute(inside)) {
      throw refuse("--git-folder ต้องอยู่ใน repo");
    }
    await git("init", "--quiet").catch((error: unknown) => {
      throw refuse(reasonOf(error));
    });
    await pull();
  } catch (error) {
    await remove();
    throw error;
  }
  return {
    folder: project,
    get commit() {
      return commit;
    },
    pull,
    remove,
  };
}
