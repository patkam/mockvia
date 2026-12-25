import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import manifest from "../package.json" with { type: "json" };
import { shopCopy } from "./open-cli.js";

const program = fileURLToPath(new URL("../dist/main.js", import.meta.url));

it("needs only the packages that it declares", async () => {
  const code = await readFile(program, "utf8");
  const packages = [
    ...code.matchAll(/^(?:import|export) .*?"([^."][^"]*)";$/gm),
  ]
    .map(([, name = ""]) => name)
    .filter((name) => !name.startsWith("node:"))
    .map((name) => /^(@[^/]+\/)?[^/]+/.exec(name)?.[0] ?? name)
    .filter((name) => !builtinModules.includes(name));
  expect(packages.length).toBeGreaterThan(0);
  for (const name of packages) {
    expect(Object.keys(manifest.dependencies)).toContain(name);
  }
});

it.skipIf(process.platform === "win32")(
  "serves until it is told to stop, and frees the ports",
  async () => {
    const child = spawn(
      process.execPath,
      [program, "serve", "--port", "0", "--control-port", "0"],
      { cwd: await shopCopy(), stdio: ["ignore", "pipe", "inherit"] },
    );
    let text = "";
    while (!/Control API +http\S+\n/.test(text)) {
      const [chunk] = await once(child.stdout, "data");
      text += chunk;
    }
    const urls = text.match(/http:\/\/\S+/g) ?? [];
    expect(urls).toHaveLength(2);
    expect((await fetch(`${urls[0]}/cart`)).status).toBe(200);
    child.kill("SIGTERM");
    expect(await once(child, "exit")).toEqual([0, null]);
    for (const url of urls) await expect(fetch(url)).rejects.toThrow();
  },
);
