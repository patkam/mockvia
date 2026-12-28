import { once } from "node:events";
import { rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { DriftNews } from "@mockvia/protocol";
import {
  type LoadedProject,
  loadProject,
} from "@mockvia/schema/project-folder";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DriftTimer } from "../src/drift-timer.js";
import { folder, openHost } from "./open-host.js";

const cleanups: (() => void)[] = [];
const hour = 60 * 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
});

afterEach(() => {
  for (const undo of cleanups.splice(0).reverse()) undo();
  vi.useRealTimers();
});

const api = (...required: string[]) =>
  JSON.stringify({
    openapi: "3.0.3",
    info: { title: "Shop", version: "1" },
    paths: {
      "/user": {
        get: {
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required,
                    properties: {
                      name: { type: "string" },
                      age: { type: "integer" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

const files = {
  "mockvia.yaml": "name: shop\nopenapi: api.json\n",
  "api.json": api("name"),
  "routes/user.yaml":
    "id: user\nmethod: GET\nurl: /user\ndefault: ok\nresponses: { ok: { body: { name: Bob } } }\n",
};

async function startApi(onAsked: () => void = () => {}) {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(`${request.method} ${request.url}`);
    onAsked();
    response.setHeader("Content-Type", "application/json");
    response.end('{ "name": "Ann" }');
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { target: `http://127.0.0.1:${port}`, asked };
}

async function openTimer(more: Record<string, string> = {}) {
  const path = await folder({ ...files, ...more });
  const checks: (DriftNews | null)[] = [];
  let loaded: LoadedProject | undefined = await loadProject(path);
  const timer = new DriftTimer({
    loaded: () => loaded,
    onChecked: (news) => checks.push(news),
  });
  cleanups.push(() => timer.stop());
  const checked = (count: number) =>
    vi.waitFor(() => expect(checks).toHaveLength(count));
  const reload = async () => {
    loaded = await loadProject(path);
  };
  const lose = () => {
    loaded = undefined;
  };
  const write = (file: string, text: string) =>
    writeFile(join(path, file), text);
  return { path, timer, checks, checked, reload, lose, write };
}

const quiet = () => new Promise((resolve) => setTimeout(resolve, 100));

it("checks at once, then again after the given hours", async () => {
  const { timer, checks, checked, write } = await openTimer();
  timer.set({ everyHours: 2, live: false });
  await checked(1);
  expect(checks).toEqual([null]);

  await write("api.json", api("name", "age"));
  vi.advanceTimersByTime(2 * hour - 60_000);
  timer.set({ everyHours: 2, live: false });
  await quiet();
  expect(checks).toHaveLength(1);
  vi.advanceTimersByTime(60_000);
  await checked(2);
  expect(checks[1]).toEqual({ outdated: 1 });

  timer.set({ everyHours: 1, live: false });
  vi.advanceTimersByTime(hour);
  await checked(3);
  expect(checks[2]).toBeNull();

  timer.stop();
  vi.advanceTimersByTime(9 * hour);
  await quiet();
  expect(checks).toHaveLength(3);
});

it("waits until there is something to compare with", async () => {
  const { timer, checks, checked, reload, lose, write } = await openTimer({
    "mockvia.yaml": "name: shop\n",
  });
  timer.set({ everyHours: 24, live: true });
  await quiet();
  expect(checks).toEqual([]);
  lose();
  vi.advanceTimersByTime(60_000);
  await quiet();
  expect(checks).toEqual([]);
  await write("mockvia.yaml", files["mockvia.yaml"]);
  await reload();
  vi.advanceTimersByTime(60_000);
  await checked(1);
});

it("sends to the real API only after that is turned on", async () => {
  const { target, asked } = await startApi();
  const { timer, checked } = await openTimer({
    "mockvia.yaml": `name: shop\nopenapi: api.json\nproxy: { target: "${target}" }\n`,
  });
  timer.set({ everyHours: 24, live: false });
  await checked(1);
  expect(asked).toEqual([]);
  timer.set({ everyHours: 24, live: true });
  await checked(2);
  expect(asked).toEqual(["GET /user"]);
});

it("stops a check that is turned off meanwhile", async () => {
  let turnOff = () => {};
  const { target, asked } = await startApi(() => turnOff());
  const { timer, checks } = await openTimer({
    "mockvia.yaml": `name: shop\nproxy: { target: "${target}" }\n`,
  });
  turnOff = () => timer.set({ everyHours: 24, live: false });
  timer.set({ everyHours: 24, live: true });
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  await quiet();
  expect(checks).toEqual([]);
  expect(timer.failures).toEqual([]);
});

it("keeps why a check failed until the next one works", async () => {
  const { path, timer, checks, checked, write } = await openTimer();
  await rm(join(path, "api.json"));
  timer.set({ everyHours: 1, live: false });
  await checked(1);
  expect(checks).toEqual([null]);
  expect(timer.failures).toMatchObject([
    { against: "openapi", problems: [{ message: expect.any(String) }] },
  ]);
  await write("api.json", files["api.json"]);
  await rm(join(path, ".mockvia"), { recursive: true, force: true });
  await write(".mockvia", "");
  vi.advanceTimersByTime(hour);
  await checked(2);
  expect(timer.failures).toMatchObject([{ problems: [{ file: path }] }]);
  await rm(join(path, ".mockvia"));
  vi.advanceTimersByTime(hour);
  await checked(3);
  expect(timer.failures).toEqual([]);
});

it("is set for each project by the app", async () => {
  vi.useRealTimers();
  const { client, events } = await openHost();
  const path = await folder({ ...files, "api.json": api("age") });
  await client.call("drift.schedule", { path, settings: null });
  const settings = { everyHours: 24, live: false };
  await client.call("drift.schedule", { path, settings });
  await vi.waitFor(() =>
    expect(events).toContainEqual({
      type: "driftChecked",
      path,
      news: { outdated: 1 },
    }),
  );
  expect(await client.call("drift.failures", { path })).toEqual([]);
  await client.call("drift.schedule", { path, settings: null });
  await expect(
    client.call("drift.schedule", {
      path,
      settings: { everyHours: 0, live: false },
    }),
  ).rejects.toThrow();
});
