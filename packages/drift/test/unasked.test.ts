import type { MockFile } from "@mockvia/schema";
import { describe, expect, it } from "vitest";
import { type Against, checkProject, checkUnasked } from "../src/index.js";
import {
  apiWith,
  openProject,
  startApi,
  userMock,
  userSchema,
} from "./project.js";

const ann = { id: 1, name: "Ann" };
const at = { check: { url: "/users/1" } };
const never = new AbortController().signal;

async function openChecked(...args: Parameters<typeof openProject>) {
  const project = await openProject(...args);
  const isNews = async (against: Against, signal = never) =>
    checkUnasked(await project.load(), against, signal);
  return { ...project, isNews };
}

describe("checking without being asked", () => {
  it("tells news only when the difference changes", async () => {
    const { isNews, write, writeMock } = await openChecked(
      [userMock(ann)],
      { openapi: "api.json" },
      { "api.json": apiWith(userSchema) },
    );
    expect(await isNews("openapi")).toBe(false);

    const withPhone = (required: string[]) =>
      apiWith({
        ...userSchema,
        required: ["id", "name", ...required],
        properties: { ...userSchema.properties, phone: { type: "string" } },
      });
    await write("api.json", withPhone([]));
    expect(await isNews("openapi")).toBe(false);
    await write("api.json", withPhone(["phone"]));
    expect(await isNews("openapi")).toBe(true);
    expect(await isNews("openapi")).toBe(false);

    await writeMock(userMock({ ...ann, name: "Bob" }));
    expect(await isNews("openapi")).toBe(false);
    await write("api.json", withPhone(["phone", "age"]));
    expect(await isNews("openapi")).toBe(true);
    await writeMock(userMock({ ...ann, phone: "1", age: 2 }));
    expect(await isNews("openapi")).toBe(true);
    expect(await isNews("openapi")).toBe(false);
  });

  it("does not tell again what a person has just seen", async () => {
    const { isNews, load } = await openChecked(
      [userMock({ id: 1 })],
      { openapi: "api.json" },
      { "api.json": apiWith(userSchema) },
    );
    await checkProject(await load(), { against: "openapi" });
    expect(await isNews("openapi")).toBe(false);
  });

  it("remembers the difference while the real API is away", async () => {
    let status = 200;
    const { target } = await startApi(() => ({
      status,
      body: { ...ann, age: 20 },
    }));
    const { isNews, check, read } = await openChecked([userMock(ann, at)], {
      proxy: { target },
    });
    expect(await isNews("live")).toBe(true);
    status = 503;
    expect(await isNews("live")).toBe(false);
    expect(await isNews("live")).toBe(false);
    expect(await read(".mockvia/drift.json")).toContain("lastDifference");
    expect((await check("live"))["user/ok"]?.result).toBe("unchecked");
    status = 200;
    expect(await isNews("live")).toBe(false);
  });

  it("never sends anything but GET, and keeps what is known of the rest", async () => {
    const { target, asked } = await startApi(() => ({ body: {} }));
    const { isNews, check, read } = await openChecked(
      [
        userMock(ann, at),
        userMock(
          { done: true },
          { id: "post", method: "POST", url: "/a", check: { send: true } },
        ),
      ],
      { proxy: { target } },
    );
    await check("live", "post");
    asked.length = 0;
    expect(await isNews("live")).toBe(true);
    expect(asked.map(({ method }) => method)).toEqual(["GET"]);
    const { mocks } = JSON.parse(await read(".mockvia/drift.json"));
    expect(mocks.post.ok.live.result).toBe("changed");
  });

  it("stops without saving when it is no longer wanted", async () => {
    const stop = new AbortController();
    const { target, asked } = await startApi(() => {
      stop.abort();
      return { body: {} };
    });
    const { isNews, read } = await openChecked(
      [userMock(ann, at), userMock(ann, { ...at, id: "other", url: "/b" })],
      { proxy: { target } },
    );
    await expect(isNews("live", stop.signal)).rejects.toThrow();
    expect(asked).toHaveLength(1);
    await expect(read(".mockvia/drift.json")).rejects.toThrow();
  });

  it("keeps both results when two checks end together", async () => {
    const { target } = await startApi(() => ({ body: ann }));
    const { isNews, read } = await openChecked(
      [userMock(ann, at)],
      { openapi: "api.json", proxy: { target } },
      { "api.json": apiWith(userSchema) },
    );
    await Promise.all([isNews("openapi"), isNews("live"), isNews("openapi")]);
    const { mocks } = JSON.parse(await read(".mockvia/drift.json"));
    expect(Object.keys(mocks.user.ok).sort()).toEqual(["live", "openapi"]);
  });

  it("leaves out WebSocket mocks, and says why when asked for one", async () => {
    const chat: MockFile = {
      id: "chat",
      method: "GET",
      url: "/chat",
      websocket: {},
      responses: { hi: { messages: [{ body: "hi" }] } },
    };
    const { isNews, load } = await openChecked(
      [chat],
      { openapi: "api.json" },
      { "api.json": apiWith(userSchema) },
    );
    expect(await isNews("openapi")).toBe(false);
    const against = "openapi";
    expect(await checkProject(await load(), { against })).toEqual([]);
    expect(
      await checkProject(await load(), { against, mock: "chat" }),
    ).toMatchObject([{ check: { result: "unchecked" } }]);
  });
});
