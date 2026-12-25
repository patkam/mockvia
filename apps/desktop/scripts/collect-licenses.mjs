import { execFileSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

const app = join(import.meta.dirname, "..");
const target = join(app, "src-tauri/target/engine/licenses");
const licenseFile = /^(licen[cs]e|copying|notice|unlicense)/i;
const options = {
  encoding: "utf8",
  maxBuffer: 1 << 28,
  stdio: ["ignore", "pipe", "inherit"],
};

function npmPackages() {
  const args = [
    "licenses",
    "list",
    "--json",
    "--prod",
    "--filter=@mockvia/desktop...",
    "--filter=@mockvia/engine-host...",
  ];
  const text = execFileSync("pnpm", args, {
    ...options,
    cwd: app,
    shell: process.platform === "win32",
  });
  return Object.values(JSON.parse(text))
    .flat()
    .flatMap(({ name, versions, paths, license }) =>
      paths.map((folder, index) => ({
        name,
        version: versions[index] ?? versions[0],
        license,
        folder,
      })),
    );
}

function crates() {
  const { host } =
    /^host: (?<host>.+)$/m.exec(execFileSync("rustc", ["-vV"], options))
      ?.groups ?? {};
  const args = [
    "metadata",
    "--format-version=1",
    "--locked",
    `--filter-platform=${host}`,
  ];
  const text = execFileSync("cargo", args, {
    ...options,
    cwd: join(app, "src-tauri"),
  });
  return JSON.parse(text)
    .packages.filter(({ source }) => source !== null)
    .map(({ name, version, license, manifest_path }) => ({
      name,
      version,
      license,
      folder: dirname(manifest_path),
    }));
}

async function noticeOf({ name, version, license, folder }) {
  const files = (await readdir(folder, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && licenseFile.test(entry.name))
    .map((entry) => join(folder, entry.name));
  const texts = await Promise.all(files.map((file) => readFile(file, "utf8")));
  const title = `${name} ${version} (${license ?? "see below"})`;
  return [title, ...texts.map((text) => text.trim())].join("\n\n");
}

async function copyNodeLicense() {
  const folder = dirname(process.execPath);
  for (const file of ["LICENSE", "../LICENSE"]) {
    try {
      await copyFile(join(folder, file), join(target, "Node.txt"));
      return;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  throw new Error(`no LICENSE of Node.js near ${process.execPath}`);
}

await mkdir(target, { recursive: true });
await copyNodeLicense();
for (const [file, packages] of [
  ["JavaScript.txt", npmPackages()],
  ["Rust.txt", crates()],
]) {
  const sorted = packages.sort((a, b) => a.name.localeCompare(b.name));
  const notices = await Promise.all(sorted.map(noticeOf));
  await writeFile(
    join(target, file),
    `${notices.join(`\n\n${"-".repeat(72)}\n\n`)}\n`,
  );
  console.log(`${file}: ${packages.length} packages`);
}
