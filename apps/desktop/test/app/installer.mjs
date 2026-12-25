import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (command, args) =>
  execFileSync(command, args, { stdio: "inherit" });

function msi(file) {
  const app = join(process.env.ProgramFiles, "Mockvia", "mockvia-desktop.exe");
  return {
    app,
    licenses: join(app, "../licenses"),
    install: () => run("msiexec", ["/i", file, "/qn", "/norestart"]),
    uninstall: () => run("msiexec", ["/x", file, "/qn", "/norestart"]),
  };
}

function dmg(file) {
  const bundle = "/Applications/Mockvia.app";
  const contents = join(bundle, "Contents");
  return {
    app: join(contents, "MacOS/mockvia-desktop"),
    licenses: join(contents, "Resources/licenses"),
    install: async () => {
      const volume = await mkdtemp(join(tmpdir(), "mockvia-dmg-"));
      run("hdiutil", ["attach", file, "-nobrowse", "-mountpoint", volume]);
      try {
        run("cp", ["-R", join(volume, "Mockvia.app"), bundle]);
      } finally {
        run("hdiutil", ["detach", volume]);
      }
      run("codesign", ["--verify", "--deep", "--strict", bundle]);
    },
    uninstall: () => rm(bundle, { recursive: true }),
  };
}

export function installerOf(file) {
  const installer = file.endsWith(".msi") ? msi(file) : dmg(file);
  const { app, licenses, install, uninstall } = installer;
  return {
    app,
    async install() {
      if (existsSync(app)) throw new Error(`${app} is already installed`);
      await install();
      for (const path of [app, join(licenses, "Node.txt")]) {
        if (!existsSync(path)) throw new Error(`${path} was not installed`);
      }
      console.log(`installed ${app}`);
    },
    async uninstall() {
      await uninstall();
      if (existsSync(app)) throw new Error(`${app} is still there`);
      console.log("uninstalled");
    },
  };
}
