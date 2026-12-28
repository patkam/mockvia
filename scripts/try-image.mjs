import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [image, gitUrl] = process.argv.slice(2);
const root = resolve(import.meta.dirname, "..");
const example = join(root, "examples/shop-demo");
const token = randomBytes(16).toString("hex");
const containers = [];
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();

function start(...options) {
  const id = docker(
    ...["run", "--detach", "--env", `MOCKVIA_TOKEN=${token}`],
    ...["--publish", "127.0.0.1::4000", "--publish", "127.0.0.1::4100"],
    ...options,
    image,
  );
  containers.push(id);
  const urlOf = (port) => `http://${docker("port", id, port).split("\n")[0]}`;
  return { id, url: urlOf("4000"), control: urlOf("4100") };
}

async function untilHealthy(id) {
  for (let round = 0; round < 60; round++) {
    const health = docker("inspect", "-f", "{{.State.Health.Status}}", id);
    if (health === "healthy") return;
    await sleep(500);
  }
  throw new Error(`not healthy\n${docker("logs", id)}`);
}

async function serveHere() {
  const program = join(root, "packages/cli/dist/main.js");
  const child = spawn(
    process.execPath,
    [program, "serve", example, "--port", "0", "--control-port", "0"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  let text = "";
  while (!/Control API +http\S+\n/.test(text)) {
    const [chunk] = await once(child.stdout, "data");
    text += chunk;
  }
  return { url: /http\S+/.exec(text)[0], stop: () => child.kill() };
}

async function answersOf(url) {
  const post = (path, body) => [path, { method: "POST", body }];
  const answers = [];
  for (const [path, init] of [
    post("/login", '{"username":"user","password":"1234"}'),
    post("/login", '{"username":"user","password":"no"}'),
    post("/users/search?name=xxx", '{"type":"vip"}'),
    post("/cart", '{"id":"a","name":"hat"}'),
    ["/cart"],
    ["/none"],
  ]) {
    const reply = await fetch(`${url}${path}`, init);
    const { status, headers } = reply;
    const match = headers.get("x-mockvia-match");
    answers.push({ path, status, match, body: await reply.text() });
  }
  return answers;
}

const ask = (control, path, { headers, ...init } = {}) =>
  fetch(`${control}/__mockvia/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...headers },
  });

function refusesToOpenWithoutToken() {
  try {
    docker("run", "--rm", "--volume", `${example}:/project:ro`, image);
  } catch ({ status, stderr }) {
    assert.equal(status, 2);
    assert.match(String(stderr), /MOCKVIA_TOKEN/);
    return;
  }
  throw new Error("the image started without a token");
}

async function servesTheMountedProject() {
  const { id, url, control } = start("--volume", `${example}:/project:ro`);
  await untilHealthy(id);
  const here = await serveHere();
  try {
    assert.deepEqual(await answersOf(url), await answersOf(here.url));
  } finally {
    here.stop();
  }
  assert.notEqual(docker("exec", id, "id", "-u"), "0");
  assert.ok(!docker("logs", id).includes(token));

  const refused = await fetch(`${control}/__mockvia/health`);
  assert.equal(refused.status, 401);

  const testers = [
    ["a", "ok-200", 200],
    ["b", "error-500", 500],
  ];
  await Promise.all(
    testers.map(async ([session, response, status]) => {
      const path = `routes/post-orders/override?session=${session}`;
      const forced = await ask(control, path, {
        method: "PUT",
        body: JSON.stringify({ response }),
      });
      assert.equal(forced.status, 200);
      for (let round = 0; round < 20; round++) {
        const reply = await fetch(`${url}/orders`, {
          method: "POST",
          body: "{}",
          headers: { "X-Mockvia-Session": session },
        });
        assert.equal(reply.status, status);
      }
    }),
  );
  const stopped = performance.now();
  docker("stop", id);
  assert.ok(performance.now() - stopped < 8000, "it did not stop when asked");
}

async function servesFromGit() {
  const { id, url, control } = start(
    ...["--env", `MOCKVIA_GIT_URL=${gitUrl}`],
    ...["--env", "MOCKVIA_GIT_FOLDER=examples/shop-demo"],
  );
  await untilHealthy(id);
  assert.equal((await fetch(`${url}/cart`)).status, 200);
  const reloaded = await ask(control, "reload", { method: "POST" });
  assert.equal(reloaded.status, 200);
  assert.match((await reloaded.json()).commit, /^[0-9a-f]{40}$/);
}

try {
  refusesToOpenWithoutToken();
  await servesTheMountedProject();
  if (gitUrl) await servesFromGit();
  console.log(`${image} works`);
} finally {
  if (containers.length > 0) docker("rm", "--force", ...containers);
}
