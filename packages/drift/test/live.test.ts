import { access } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { currentDrifts, readReport } from "../src/index.js";
import { openProject, startApi, userMock } from "./project.js";

const ann = { id: 1, name: "Ann" };
const at = { check: { url: "/users/1" } };

describe("comparing with the real API", () => {
  it("reports a field that the real API added", async () => {
    const { target, asked } = await startApi(() => ({
      body: { ...ann, email: "ann@example.com" },
    }));
    const project = await openProject([userMock(ann, at)], {
      proxy: { target: `${target}/api` },
    });
    expect(await project.check("live")).toEqual({
      "user/ok": {
        result: "changed",
        changes: [{ kind: "added", path: "email", real: "string" }],
      },
    });
    expect(asked[0]?.url).toBe("/api/users/1");
  });

  it("sends only GET unless a mock allows more", async () => {
    const { target, asked } = await startApi(() => ({ body: { done: true } }));
    const methods = ["POST", "PUT", "PATCH", "DELETE"] as const;
    const mocks = methods.map((method) =>
      userMock({ done: true }, { id: method.toLowerCase(), method, url: "/a" }),
    );
    const project = await openProject(mocks, { proxy: { target } });
    const checked = Object.values(await project.check("live"));
    expect(checked.map(({ result }) => result)).toEqual(
      methods.map(() => "unchecked"),
    );
    await expect(
      project.propose({ mock: "post", against: "live" }),
    ).rejects.toThrow("POST");
    expect(asked).toEqual([]);

    await project.writeMock({
      ...userMock({ done: true }, { id: "post", method: "POST", url: "/a" }),
      check: { send: true, body: { a: 1 } },
    });
    expect((await project.check("live", "post"))["post/ok"]?.result).toBe(
      "same",
    );
    expect(asked).toMatchObject([
      {
        method: "POST",
        body: '{"a":1}',
        headers: { "content-type": "application/json" },
      },
    ]);
  });

  it("builds the request from the matcher", async () => {
    const { target, asked } = await startApi(({ url }) => ({
      status: url?.includes("bad") ? 400 : 200,
      body: {},
    }));
    const form = { "Content-Type": { regex: "x-www-form-urlencoded" } };
    const project = await openProject(
      [
        {
          id: "search",
          method: "POST",
          url: "/search",
          check: { send: true },
          default: "ok",
          responses: { ok: { body: {} }, bad: { status: 400, body: {} } },
          matchers: [
            {
              id: "one",
              query: { q: "bad", old: { exists: false } },
              headers: { "X-A": "1", Authorization: { exists: true } },
              body: { fields: { "user.name": "ann", gone: { exists: false } } },
              response: "bad",
            },
            {
              id: "two",
              headers: form,
              body: { fields: { user: "bob" } },
              response: "ok",
            },
            {
              id: "three",
              query: { q: { regex: "." } },
              check: { url: "/search?q=x", body: [1] },
              response: "ok",
            },
          ],
        },
      ],
      { proxy: { target } },
    );
    expect(await project.check("live")).toMatchObject({
      "search/ok": { result: "same" },
      "search/bad": { result: "same" },
    });
    expect(asked.map(({ url, body }) => `${url} ${body}`)).toEqual([
      "/search user=bob",
      "/search?q=x [1]",
      "/search ",
      '/search?q=bad {"user":{"name":"ann"}}',
    ]);
    expect(asked[3]?.headers).toMatchObject({ "x-a": "1" });
  });

  it("sends one choice of each group, and nothing that is refused", async () => {
    const { target, asked } = await startApi(() => ({ body: {} }));
    const project = await openProject(
      [
        {
          id: "groups",
          method: "GET",
          url: "/groups",
          responses: { ok: { body: {} } },
          matchers: [
            {
              id: "m",
              query: { name: "xxx", role: { not: "admin" } },
              groups: [
                {
                  any: [
                    { query: "type", is: { regex: "v.*" } },
                    { query: "type", is: "gold" },
                  ],
                },
              ],
              response: "ok",
            },
          ],
        },
      ],
      { proxy: { target } },
    );
    await project.check("live");
    expect(asked.map(({ url }) => url)).toEqual(["/groups?name=xxx&type=gold"]);
  });

  it("asks for a sample when it cannot tell what to send", async () => {
    const { target, asked } = await startApi(() => ({ body: {} }));
    const withMatcher = (id: string, matcher: object) => ({
      id,
      url: "/a",
      responses: { ok: { body: {} } },
      default: "ok",
      matchers: [{ id: "m", response: "other", ...matcher }],
    });
    const other = { ok: { body: {} }, other: { body: {} } };
    const mocks = [
      withMatcher("query", { query: { q: { regex: "a" } } }),
      withMatcher("header", { headers: { "X-A": { exists: true } } }),
      withMatcher("regex", { body: { regex: "a" } }),
      withMatcher("field", { body: { fields: { a: { regex: "b" } } } }),
      withMatcher("partial", { body: { fields: { "a[*].b": "c" } } }),
      { id: "param", url: "/users/:id", responses: other, default: "other" },
      {
        id: "any",
        method: "ANY" as const,
        url: "/a",
        responses: other,
        default: "other",
      },
      {
        id: "fault",
        url: "/a",
        responses: { other: { fault: "empty" as const } },
        default: "other",
      },
    ].map((mock) => ({ ...mock, responses: { ...other, ...mock.responses } }));
    const project = await openProject(mocks, { proxy: { target } });
    const checked = await project.check("live");
    for (const { id } of mocks) {
      expect([id, checked[`${id}/other`]?.result]).toEqual([id, "unchecked"]);
      expect(checked[`${id}/other`]?.reason).toBeTruthy();
    }
    expect(checked["param/ok"]?.reason).toContain("matcher");
    expect(asked).toHaveLength(5);
  });

  it("compares status, text and bodies that are not JSON", async () => {
    const answers: Record<string, { status?: number; body?: string }> = {
      "/created": { status: 201 },
      "/denied": { status: 401 },
      "/text": { body: "hello" },
      "/json": { body: "{}" },
      "/none": { status: 204 },
      "/big": { body: "x".repeat(3 * 1024 * 1024) },
      "/binary": { body: "\u0000\u0001\u0000" },
    };
    const { target } = await startApi(({ url }) => ({
      type: url === "/binary" ? "image/png" : "text/plain",
      body: "",
      ...answers[url ?? ""],
    }));
    const project = await openProject(
      Object.keys(answers).map((url) => ({
        id: url.slice(1),
        url,
        default: "ok",
        responses: {
          ok: url === "/none" ? { status: 204 } : { status: 200, body: "hi" },
        },
      })),
      { proxy: { target } },
    );
    const checked = await project.check("live");
    const results = Object.fromEntries(
      Object.entries(checked).map(([key, { result }]) => [key, result]),
    );
    expect(results).toEqual({
      "created/ok": "changed",
      "denied/ok": "unchecked",
      "text/ok": "same",
      "json/ok": "changed",
      "none/ok": "same",
      "big/ok": "unchecked",
      "binary/ok": "unchecked",
    });
  });

  it("stops asking a server that does not answer", async () => {
    const mocks = [1, 2, 3, 4, 5].map((id) =>
      userMock(ann, { id: `m${id}`, url: `/${id}` }),
    );
    const project = await openProject(mocks, {
      proxy: { target: "http://127.0.0.1:1" },
    });
    const checked = Object.values(await project.check("live"));
    expect(new Set(checked.map(({ reason }) => reason))).toEqual(
      new Set([expect.stringContaining("ECONNREFUSED")]),
    );
  });

  it("refuses to start without a target, with itself or without secrets", async () => {
    const check = async (project: object) =>
      (await openProject([userMock(ann)], project)).check("live");
    await expect(check({})).rejects.toThrow("URL");
    await expect(
      check({ port: 4555, proxy: { target: "http://localhost:4555" } }),
    ).rejects.toThrow("mock server");
    const headers = { Authorization: `Bearer \${MOCKVIA_T}` };
    await expect(
      check({ proxy: { target: "https://api.test", headers } }),
    ).rejects.toThrow("MOCKVIA_T");
  });
});

describe("what is kept", () => {
  it("has no values and no secrets, and git ignores it", async () => {
    const { target, asked } = await startApi(() => ({
      body: { ...ann, token: "tok-9" },
    }));
    const project = await openProject(
      [userMock(ann, at)],
      {
        proxy: {
          target,
          headers: { Authorization: `Bearer \${MOCKVIA_T}` },
        },
      },
      { ".env": "MOCKVIA_T=s3cret" },
    );
    await project.check("live");
    expect(asked[0]?.headers.authorization).toBe("Bearer s3cret");
    const saved = await project.read(".mockvia/drift.json");
    for (const secret of ["s3cret", "Authorization", "tok-9", "Ann"]) {
      expect(saved).not.toContain(secret);
    }
    expect(JSON.parse(saved).mocks.user.ok.live).toMatchObject({
      result: "changed",
      checkedAt: expect.stringMatching(/^\d{4}-.*Z$/),
    });
    expect(await project.read(".mockvia/.gitignore")).toBe("*\n");
  });

  it("joins runs and forgets a response that changed since", async () => {
    const { target } = await startApi(() => ({ body: ann }));
    const second = userMock(ann, { id: "b", url: "/b" });
    const project = await openProject([userMock(ann, at), second], {
      proxy: { target },
    });
    const current = async () => {
      const { mocks } = await project.load();
      const drifts = currentDrifts(await readReport(project.folder), mocks);
      return drifts.map(({ mock }) => mock);
    };
    await expect(access(join(project.folder, ".mockvia"))).rejects.toThrow();
    expect(await current()).toEqual([]);
    await project.check("live", "user");
    await project.check("live", "b");
    expect(await current()).toEqual(["b", "user"]);
    await project.writeMock(userMock({ id: 2 }, at));
    expect(await current()).toEqual(["b"]);
    await project.write(".mockvia/drift.json", "{broken");
    expect(await current()).toEqual([]);
  });
});

describe("a fix from the real API", () => {
  it("adds fields or takes the whole answer, hiding secrets", async () => {
    const { target } = await startApi(() => ({
      body: { ...ann, token: "tok-9", tags: [{ a: 1 }, { a: 2, b: null }] },
    }));
    const project = await openProject([userMock({ id: 5 }, at)], {
      proxy: { target },
    });
    const live = { mock: "user", against: "live" as const };
    const filled = await project.propose(live);
    expect(filled.mock.responses.ok?.body).toEqual({
      id: 5,
      name: "Ann",
      token: "***",
      tags: [{ a: 1 }, { a: 2, b: null }],
    });
    expect(filled.secrets.map(({ place }) => place)).toEqual([
      expect.stringContaining("token"),
    ]);
    await project.writeMock(filled.mock);
    expect((await project.check("live"))["user/ok"]?.result).toBe("same");
    const whole = await project.propose({
      ...live,
      way: "replace",
      keepSecrets: true,
    });
    expect(whole.mock.responses.ok?.body).toMatchObject({
      id: 1,
      token: "tok-9",
    });
  });

  it("refuses an answer of another kind", async () => {
    const { target } = await startApi(({ url }) =>
      url === "/text"
        ? { body: "plain", type: "text/plain" }
        : { status: 500, body: {} },
    );
    const project = await openProject(
      [
        userMock(ann, at),
        userMock(ann, { id: "text", url: "/text" }),
        userMock(ann, { id: "loose", default: undefined }),
      ],
      { proxy: { target } },
    );
    const live = (mock: string) => project.propose({ mock, against: "live" });
    await expect(live("user")).rejects.toThrow("500");
    await expect(live("text")).rejects.toThrow("JSON");
    await expect(live("loose")).rejects.toThrow("matcher");
  });
});
