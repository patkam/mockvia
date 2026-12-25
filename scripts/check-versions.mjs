import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file) => readFile(join(root, file), "utf8");
const versionIn = async (file) => JSON.parse(await read(file)).version;
const app = "apps/desktop/package.json";
const crate = "apps/desktop/src-tauri/Cargo.toml";

const version = await versionIn(app);
const others = {
  "apps/engine-host/package.json": await versionIn(
    "apps/engine-host/package.json",
  ),
  "packages/cli/package.json": await versionIn("packages/cli/package.json"),
  [crate]: /^version = "(.+)"$/m.exec(await read(crate))?.[1],
};
for (const [file, found] of Object.entries(others)) {
  if (found === version) continue;
  console.error(`${file}: version เป็น ${found} แต่ ${app} เป็น ${version}`);
  process.exitCode = 1;
}
