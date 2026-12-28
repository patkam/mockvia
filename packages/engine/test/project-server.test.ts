import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  type ProjectServer,
  type ProjectServerOptions,
  type ReloadEvent,
  startProject,
  watchFolder,
} from "../src/index.js";

let folder: string;
let server: ProjectServer | undefined;
let events: ReloadEvent[];

const route = (body: string) =>
  `id: a\nmethod: GET\nurl: /a\ndefault: ok\nresponses:\n  ok: { body: ${body} }\n  other: { body: other }\n`;
const write = (name: string, text: string) =>
  writeFile(join(folder, name), text);
const answer = async (path = "/a") =>
  (await fetch(`${server?.url}${path}`)).text();
const within = (check: () => unknown) =>
  vi.waitFor(check, { timeout: 1000, interval: 20 });

async function start(options: ProjectServerOptions = {}) {
  server = await startProject(folder, {
    settings: { port: 0 },
    ...options,
    onReload: (event) => events.push(event),
  });
  return server;
}

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "mockvia-")));
  events = [];
  await mkdir(join(folder, "routes"));
  await write("mockvia.yaml", "name: x\n");
  await write("routes/a.yaml", route("one"));
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  await rm(folder, { recursive: true, force: true });
});

test("serves the example project", async () => {
  const example = new URL("../../../examples/shop-demo", import.meta.url);
  await cp(fileURLToPath(example), folder, { recursive: true });
  const { url } = await start();
  const response = await fetch(`${url}/users/search?name=xxx`, {
    method: "POST",
    body: JSON.stringify({ type: "vip" }),
  });
  expect(await response.json()).toEqual({ id: 9, name: "xxx", type: "vip" });
});

test("a changed file is used within a second", async () => {
  await start();
  expect(await answer()).toBe("one");
  await write("routes/a.yaml", route("two"));
  await within(async () => expect(await answer()).toBe("two"));
});

test("files replaced, added and removed are noticed too", async () => {
  await start();
  await write("routes/a.yaml.123.tmp", route("two"));
  await rename(
    join(folder, "routes/a.yaml.123.tmp"),
    join(folder, "routes/a.yaml"),
  );
  await within(async () => expect(await answer()).toBe("two"));
  await write(
    "routes/b.yaml",
    route("new").replace("id: a", "id: b").replace("/a", "/b"),
  );
  await within(async () => expect(await answer("/b")).toBe("new"));
  await rm(join(folder, "routes/b.yaml"));
  await within(async () =>
    expect(await answer("/b")).toContain("MOCK_NOT_FOUND"),
  );
});

test("a broken file is reported and the old mocks stay", async () => {
  await start();
  await write("routes/a.yaml", "id: [\n");
  await within(() => expect(events.at(-1)?.type).toBe("failed"));
  expect(events.at(-1)).toMatchObject({
    errors: [{ file: join(folder, "routes", "a.yaml"), line: 2 }],
  });
  expect(await answer()).toBe("one");
  await write("routes/a.yaml", route("fixed"));
  await within(async () => expect(await answer()).toBe("fixed"));
});

test("an override stays after the files change", async () => {
  const { engine } = await start();
  engine.shared.setOverride("a", "other");
  await write("routes/a.yaml", route("two"));
  await within(() => expect(events).toHaveLength(1));
  expect(await answer()).toBe("other");
  engine.shared.resetOverrides();
  expect(await answer()).toBe("two");
});

test("a new port needs a restart and says so", async () => {
  await start();
  await write("mockvia.yaml", "name: x\ncontrolPort: 4321\n");
  await within(() => expect(events).toHaveLength(1));
  expect(events[0]).toMatchObject({
    type: "reloaded",
    warnings: [{ message: expect.stringContaining("เริ่ม mock server ใหม่") }],
  });
});

test("settings win over the file, also after a reload", async () => {
  const settings = { port: 0, cors: ["http://only.example"] };
  const { engine, reload } = await start({ settings, isWatched: false });
  await write("mockvia.yaml", "name: y\nport: 4321\ncors: false\n");
  await write("routes/a.yaml", route("two"));
  expect(await answer()).toBe("one");
  expect(await reload()).toEqual([]);
  expect(await answer()).toBe("two");
  expect(engine.project).toMatchObject({ name: "y", ...settings });
  expect(events).toEqual([{ type: "reloaded", warnings: [] }]);
});

test("a reload that fails says why and keeps the old mocks", async () => {
  const { reload } = await start({ isWatched: false });
  await write("routes/a.yaml", "id: [\n");
  await expect(reload()).rejects.toThrow("a.yaml");
  expect(events).toMatchObject([{ type: "failed", errors: [{ line: 2 }] }]);
  expect(await answer()).toBe("one");
});

test("state starts from the seed at every start and the seed file is untouched", async () => {
  const seed = '[{ "id": 1 }]\n';
  await mkdir(join(folder, "state"));
  await write("state/cart.json", seed);
  await write(
    "routes/cart.yaml",
    `id: cart
method: ANY
url: /cart
state: cart
default: list
responses:
  list: { body: "{{state.cart}}" }
  added: { state: { add: "{{body}}" } }
matchers: [{ id: add, body: { fields: { id: { exists: true } } }, response: added }]
`,
  );
  const { url } = await start();
  await fetch(`${url}/cart`, { method: "POST", body: '{"id":2}' });
  expect(await answer("/cart")).toBe('[{"id":1},{"id":2}]');
  await server?.close();
  await start();
  expect(await answer("/cart")).toBe('[{"id":1}]');
  expect(await readFile(join(folder, "state/cart.json"), "utf8")).toBe(seed);
});

test("a project that cannot be loaded does not start", async () => {
  await write("mockvia.yaml", "port: 1\n");
  await expect(start()).rejects.toThrow('ต้องมี field "name"');
});

test("a reload that waits its turn reads what was saved meanwhile", async () => {
  const names: string[] = [];
  let isWaiting = false;
  let go = () => {};
  const turn = new Promise<void>((resolve) => {
    go = resolve;
  });
  const watcher = await watchFolder(
    folder,
    ({ project }) => names.push(project.name),
    () => {},
    async (reload) => {
      isWaiting = true;
      await turn;
      await reload();
    },
  );
  await write("mockvia.yaml", "name: first\n");
  await within(() => expect(isWaiting).toBe(true));
  await write("mockvia.yaml", "name: saved\n");
  go();
  await within(() => expect(names[0]).toBe("saved"));
  await watcher.close();
});
