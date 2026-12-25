import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const folder = resolve(process.argv[2]);
const { version } = JSON.parse(
  readFileSync(join(root, "apps/desktop/package.json"), "utf8"),
);
const tag = `v${version}`;
const notes = join(root, `docs/releases/${version}.md`);
const commit = process.argv[3];

const gh = (...args) =>
  execFileSync("gh", args, { encoding: "utf8", cwd: root }).trim();

const releases = JSON.parse(
  gh("release", "list", "--limit", "100", "--json", "tagName,isDraft"),
);
const current = releases.find(({ tagName }) => tagName === tag);
if (current && !current.isDraft) {
  throw new Error(`${tag} is already published, raise the version first`);
}
if (current) {
  gh("release", "edit", tag, "--draft", "--target", commit);
} else {
  const title = `Mockvia ${version}`;
  const options = ["--title", title, "--notes-file", notes];
  gh("release", "create", tag, "--draft", "--target", commit, ...options);
}
const files = readdirSync(folder).map((file) => join(folder, file));
gh("release", "upload", tag, "--clobber", ...files);
console.log(`${tag} is a draft with ${files.length} files`);
