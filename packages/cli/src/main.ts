#!/usr/bin/env node
import { run } from "./run.js";
import { takeEnv } from "./settings.js";

process.exitCode = await run(process.argv.slice(2), {
  folder: process.cwd(),
  env: takeEnv(process.env),
  print: (line) => process.stdout.write(`${line}\n`),
  printError: (line) => process.stderr.write(`${line}\n`),
  untilStopped: () =>
    new Promise((resolve) => {
      process.once("SIGINT", () => resolve());
      process.once("SIGTERM", () => resolve());
    }),
});
