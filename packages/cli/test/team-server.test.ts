import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ControlClient } from "@mockvia/control-client";
import { afterEach, describe, expect, it } from "vitest";
import { openGit } from "../src/git-source.js";
import { cliIn, serveShop, shopCopy } from "./open-cli.js";

const token = "a-token-for-the-team";
const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

async function repo() {
  const root = await mkdtemp(join(tmpdir(), "mockvia-repo-"));
  cleanups.push(() =>
    rm(root, { recursive: true, force: true, maxRetries: 5 }),
  );
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  const commit = () => {
    git("add", ".");
    const who = ["-c", "user.name=qa", "-c", "user.email=qa@example.com"];
    git(...who, "-c", "commit.gpgsign=false", "commit", "-qnm", "change");
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  await cp(await shopCopy(), join(root, "mocks"), { recursive: true });
  return { root, git, commit };
}

const mockOf = (id: string) =>
  `id: ${id}\nmethod: GET\nurl: /${id}\ndefault: ok\nresponses: { ok: { body: ${id} } }\n`;

describe("a server for the team", () => {
  it("needs the token for the control API, and never prints it", async () => {
    const { control, server, folder } = await serveShop(["--host", "0.0.0.0"], {
      MOCKVIA_TOKEN: token,
    });
    expect((await fetch(`${control}/__mockvia/health`)).status).toBe(401);
    const asked = await cliIn(folder).mockvia("health", "--url", control);
    expect(asked).toMatchObject({ code: 2 });
    expect(asked.errors).toContain("token");
    const client = cliIn(folder, undefined, {
      MOCKVIA_TOKEN: token,
      MOCKVIA_CONTROL_PORT: new URL(control).port,
      MOCKVIA_HOST: "0.0.0.0",
    });
    expect(await client.mockvia("health")).toMatchObject({
      code: 0,
      out: expect.stringContaining("shop-demo"),
    });
    const flagged = ["reset", "--url", control, "--token", token];
    expect((await cliIn(folder).mockvia(...flagged)).code).toBe(0);
    expect(server.out.join("\n")).toContain("0.0.0.0");
    expect([...server.out, ...server.errors].join("\n")).not.toContain(token);
  });

  it.each([["option"], ["file"]])(
    "does not start without a token when the host is in the %s",
    async (place) => {
      const folder = await shopCopy();
      if (place === "file") {
        await writeFile(
          join(folder, "mockvia.yaml"),
          "name: a\nhost: 0.0.0.0\n",
        );
      }
      const host = place === "option" ? ["--host", "0.0.0.0"] : [];
      const { code, out, errors } = await cliIn(folder).mockvia(
        "serve",
        ...host,
      );
      expect({ code, out }).toEqual({ code: 2, out: "" });
      expect(errors).toMatch(/MOCKVIA_TOKEN/);
    },
  );

  it("can protect the mocks, limit pages and refuse changes", async () => {
    const mockToken = "another-one-for-mocks";
    const { url, control, server } = await serveShop([
      ...["--mock-token", mockToken, "--read-only"],
      ...["--cors", "https://app.example"],
    ]);
    const cart = (headers: Record<string, string>) =>
      fetch(`${url}/cart`, { headers });
    expect((await cart({})).status).toBe(401);
    const allowed = await cart({ "X-Mockvia-Token": mockToken });
    expect(allowed.status).toBe(200);
    const client = new ControlClient(control);
    await expect(client.reset()).rejects.toMatchObject({ code: "READ_ONLY" });
    expect(server.out.join("\n")).toContain("อ่านอย่างเดียว");
  });
});

describe("a project from git", () => {
  it("starts from the branch and folder, and pulls again on reload", async () => {
    const { root, git, commit } = await repo();
    commit();
    git("checkout", "-q", "-b", "qa");
    await writeFile(join(root, "mocks/routes/one.yaml"), mockOf("one"));
    const before = commit();
    const { url, control, server } = await serveShop([
      ...["--git-url", root, "--git-branch", "qa", "--git-folder", "mocks"],
    ]);
    expect(server.out.join("\n")).toContain(before);
    expect((await fetch(`${url}/one`)).status).toBe(200);

    const client = new ControlClient(control);
    await client.setOverride("post-orders", "error-500");
    git("mv", "mocks/routes/one.yaml", "mocks/routes/two.yaml");
    await writeFile(join(root, "mocks/routes/two.yaml"), mockOf("two"));
    const after = commit();
    expect((await fetch(`${url}/two`)).status).toBe(404);
    expect(await client.reload()).toMatchObject({ commit: after });
    expect((await fetch(`${url}/two`)).status).toBe(200);
    expect((await fetch(`${url}/one`)).status).toBe(404);
    const { routes } = await client.routes();
    expect(routes.find(({ id }) => id === "post-orders")?.override).toBe(
      "error-500",
    );

    await writeFile(join(root, "mocks/routes/two.yaml"), "id: [\n");
    commit();
    await expect(client.reload()).rejects.toMatchObject({
      code: "PROJECT_PROBLEM",
    });
    expect((await client.health()).problems).toHaveLength(1);
    expect((await fetch(`${url}/two`)).status).toBe(200);
  });

  it("explains what is wrong", async () => {
    const { root, commit } = await repo();
    commit();
    const { mockvia } = cliIn(root);
    for (const [args, text] of [
      [["--git-url", root, "--git-branch", "none"], "none"],
      [["--git-url", join(root, "none")], "ไม่ได้"],
      [["--git-url", root, "--git-folder", "../x"], "--git-folder"],
      [["--git-url", root], "mockvia.yaml"],
      [["mocks", "--git-url", root], "--git-folder"],
      [["--git-url=--upload-pack=x"], "URL"],
      [["--git-url", "https://"], "URL"],
      [["--git-url", "https://ann:hunter2@git.example/a"], "MOCKVIA_GIT_TOKEN"],
    ] as const) {
      const { code, errors } = await mockvia("serve", ...args);
      expect([args, code]).toEqual([args, 2]);
      expect(errors).toContain(text);
      expect(errors).not.toContain("hunter2");
    }
    const git = { url: "git@git.example:a/b", token: "secret" };
    await expect(openGit(git)).rejects.toThrow("https://");
  });

  it("signs in with the token, and keeps it out of the error", async () => {
    const asked: (string | undefined)[] = [];
    const host = createServer(({ headers }, response) => {
      asked.push(headers.authorization);
      response.writeHead(403).end();
    }).listen(0, "127.0.0.1");
    await new Promise((resolve) => host.once("listening", resolve));
    cleanups.push(() => host.close());
    const { port } = host.address() as AddressInfo;
    const env = { MOCKVIA_GIT_TOKEN: "git-secret" };
    const url = `http://127.0.0.1:${port}/a.git`;
    const { mockvia } = cliIn(await shopCopy(), undefined, env);
    const { code, errors } = await mockvia("serve", "--git-url", url);
    expect(code).toBe(2);
    const sent = Buffer.from("x-access-token:git-secret").toString("base64");
    expect(asked[0]).toBe(`Basic ${sent}`);
    expect(errors).toContain("403");
    expect(errors).not.toContain("git-secret");
    expect(errors).not.toContain(sent);
  });
});
