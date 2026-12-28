import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { serveShop } from "./open-cli.js";

const tests = new URL(
  "../../../examples/shop-demo/tests/sessions.mjs",
  import.meta.url,
);

it("lets the tests of the example force responses at the same time", async () => {
  const token = "a-token-for-the-tests";
  const { url, control, send } = await serveShop(["--token", token]);
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--test", "--test-reporter", "tap", fileURLToPath(tests)],
    {
      env: {
        ...env,
        MOCKS_URL: url,
        CONTROL_URL: control,
        MOCKVIA_TOKEN: token,
      },
    },
  );
  expect(stdout).toContain("# pass 5");
  expect((await send("/orders", {})).status).toBe(200);
}, 30_000);

it("answers the queries of the example by their variables", async () => {
  const { send } = await serveShop();
  const namesOf = async (variables: object) => {
    const reply = await send("/graphql", {
      operationName: "Products",
      query: "query Products($type: String) { products(type: $type) { name } }",
      variables,
    });
    const { data } = await reply.json();
    return data.products.map(({ name }: { name: string }) => name);
  };
  expect(await namesOf({})).toEqual(["กาแฟ", "ชา", "ครัวซองต์"]);
  expect(await namesOf({ type: "drink" })).toEqual(["กาแฟ", "ชา"]);
});

it("makes the same twenty Thai names in every run of the example", async () => {
  const people = async () => {
    const { url } = await serveShop();
    return (await fetch(`${url}/users`)).json();
  };
  const [first, second] = [await people(), await people()];
  expect(first).toHaveLength(20);
  expect(second).toEqual(first);
  for (const { name } of first) expect(name).toMatch(/^[\p{Script=Thai} ]+$/u);
});

it.each([
  ["vip", "vip"],
  ["gold", "vip"],
  ["normal", "a"],
])("finds a user of type %s in the example with %s", async (type, response) => {
  const { url } = await serveShop();
  const reply = await fetch(`${url}/users/search?name=xxx`, {
    method: "POST",
    body: JSON.stringify({ type }),
  });
  expect(reply.headers.get("x-mockvia-match")).toContain(
    `response=${response}`,
  );
});
