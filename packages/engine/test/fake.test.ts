import type { FakeSettings } from "@mockvia/schema";
import { describe, expect, test } from "vitest";
import type { MockRequest } from "../src/index.js";
import { engineOf, get, post } from "./project.js";

const item =
  "{ name: '{{fake.name}}', email: '{{fake.email}}', phone: '{{fake.phone}}', address: '{{fake.address}}', company: '{{fake.company}}', number: '{{fake.number 1 5}}', date: '{{fake.date}}', id: '{{fake.uuid}}' }";
const twenty = `{ $repeat: 20, item: ${item} }`;

const engineWith = (response: string, fake?: FakeSettings) =>
  engineOf(
    [
      `id: users\nmethod: ANY\nurl: /users\ndefault: ok\nresponses:\n  ok: ${response}\n`,
    ],
    fake && { fake },
  );

const answer = (
  response: string,
  fake?: FakeSettings,
  request: MockRequest = get("/users"),
) => {
  const { body = "null", ...reply } = engineWith(response, fake).handle(
    request,
  );
  return { ...reply, value: JSON.parse(body) };
};

const thai = /^[\u0e00-\u0e7f .]+$/;

describe("fake values", () => {
  test("twenty Thai users are the same every time with a seed", () => {
    const { value } = answer(`{ body: ${twenty} }`, { seed: 1 });
    expect(value).toHaveLength(20);
    expect(answer(`{ body: ${twenty} }`, { seed: 1 }).value).toEqual(value);
    expect(new Set(value.map(({ id }: { id: string }) => id)).size).toBe(20);
    for (const user of value) {
      expect(user).toEqual({
        name: expect.stringMatching(thai),
        email: expect.stringMatching(/^[\x21-\x7e]+@example\.(com|net|org)$/),
        phone: expect.stringMatching(/^0[689]\d-\d{3}-\d{4}$/),
        address: expect.stringMatching(/^\d+\/\d+ ถนน.+ \d{5}$/),
        company: expect.stringMatching(/^บริษัท .+ จำกัด$/),
        number: expect.any(Number),
        date: expect.stringMatching(/^2025-\d\d-\d\d$/),
        id: expect.stringMatching(/^[\da-f-]{36}$/),
      });
      expect([1, 2, 3, 4, 5]).toContain(user.number);
    }
  });

  test("the language comes from the response, then the project", () => {
    const english = { locale: "en", seed: 1 } as const;
    const [user] = answer(`{ body: ${twenty} }`, english).value;
    expect(user).toMatchObject({
      name: expect.stringMatching(/^[\x20-\x7e]+$/),
      phone: expect.stringMatching(/^\(\d{3}\) 555-01\d\d$/),
      address: expect.stringMatching(/, [A-Z]{2} \d{5}$/),
      company: expect.stringMatching(/^[\x20-\x7e]+$/),
    });
    const own = answer(
      "{ fake: { locale: th }, body: { name: '{{fake.name}}' } }",
      english,
    );
    expect(own.value.name).toMatch(thai);
  });

  test("a seed gives other values to other requests and seeds", () => {
    const body = "{ body: { id: '{{fake.uuid}}' } }";
    const idOf = (request: MockRequest, seed = 1) =>
      answer(body, { seed }, request).value.id;
    const ids = [
      idOf(get("/users")),
      idOf(get("/users?page=2")),
      idOf(get("/users"), 2),
      idOf(post("/users", { a: 1 })),
      idOf(post("/users", { a: 2 })),
    ];
    expect(new Set(ids).size).toBe(5);
    expect(idOf(post("/users", { a: 1 }))).toBe(ids[3]);
  });

  test("the test panel shows what a request with a seed gets", () => {
    const engine = engineWith(`{ body: ${twenty} }`, { seed: 1 });
    expect(engine.preview(get("/users")).body).toBe(
      engine.handle(get("/users")).body,
    );
  });

  test("without a seed every request gets new values", () => {
    const engine = engineWith("{ body: '{{fake.uuid}}' }");
    const { body } = engine.handle(get("/users"));
    expect(engine.handle(get("/users")).body).not.toBe(body);
  });

  test("works in headers and inside a text", () => {
    const { headers, value } = answer(
      "{ headers: { X-Id: '{{fake.uuid}}' }, body: { text: 'hi {{fake.number 7 7}}' } }",
    );
    expect(headers[0]).toEqual([
      "X-Id",
      expect.stringMatching(/^[\da-f-]{36}$/),
    ]);
    expect(value).toEqual({ text: "hi 7" });
  });
});

describe("$repeat", () => {
  const list =
    "{ body: { $repeat: '{{query.limit | 2}}', item: '{{fake.date}}' } }";
  const listOf = (query: string) =>
    answer(list, undefined, get(`/users${query}`));

  test("takes the number of items from the request", () => {
    expect(listOf("?limit=3").value).toHaveLength(3);
    expect(listOf("?limit=0").value).toEqual([]);
    expect(listOf("").value).toHaveLength(2);
  });

  test("warns when the number cannot be used", () => {
    expect(listOf("?limit=-1")).toMatchObject({
      value: [],
      warnings: ['$repeat ต้องเป็นจำนวนเต็มตั้งแต่ 0 แต่ได้ "-1"'],
    });
    const missing = "{ body: { $repeat: '{{query.limit}}', item: 1 } }";
    expect(answer(missing)).toMatchObject({
      value: [],
      warnings: ["template {{query.limit}} ไม่มีค่า"],
    });
  });

  test("lists inside lists share one limit", () => {
    const { value, warnings } = answer(
      "{ body: { $repeat: 200, item: { $repeat: 100, item: 1 } } }",
    );
    expect(value).toHaveLength(200);
    expect(value.flat()).toHaveLength(9800);
    expect(warnings).toEqual(["$repeat สร้างได้ไม่เกิน 10000 รายการต่อ response"]);
  });

  test("adds a made list to a store", () => {
    const engine = engineOf(
      [
        "id: add\nmethod: POST\nurl: /add\nstate: cart\ndefault: ok\nresponses:\n  ok: { state: { add: { id: 1, tags: { $repeat: 2, item: x } } }, body: '{{state.cart}}' }\n",
      ],
      {},
      [{}],
    );
    expect(engine.handle(post("/add", {})).body).toBe(
      '[{"id":1,"tags":["x","x"]}]',
    );
  });
});
