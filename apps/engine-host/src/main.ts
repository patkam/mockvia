import { constants } from "node:os";
import manifest from "../package.json" with { type: "json" };
import { createHandlers } from "./handlers.js";
import { startServer } from "./server.js";

const token = process.env.MOCKVIA_ENGINE_TOKEN ?? "";
delete process.env.MOCKVIA_ENGINE_TOKEN;

for (const signal of ["SIGTERM", "SIGHUP", "SIGINT"] as const) {
  process.once(signal, () => process.exit(128 + constants.signals[signal]));
}

for (const event of ["data", "end", "error"] as const) {
  process.stdin.once(event, () => process.exit(0));
}

const { port } = await startServer(token, (send) =>
  createHandlers(manifest.version, send),
);

console.log(JSON.stringify({ port }));
