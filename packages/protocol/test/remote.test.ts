import { expect, it } from "vitest";
import {
  isRemote,
  methodParams,
  readServerUrl,
  sendsTokenInClear,
} from "../src/index.js";

it("tells servers from folders", () => {
  expect(isRemote("https://mocks.example.com")).toBe(true);
  expect(isRemote("/Users/ann/http/shop")).toBe(false);
  expect(isRemote("C:\\mocks")).toBe(false);
});

it("writes the URL of a server in one way", () => {
  expect(readServerUrl(" HTTP://Mocks.Example.com:4100/ ")).toBe(
    "http://mocks.example.com:4100",
  );
  expect(readServerUrl("https://example.com:443/mocks/")).toBe(
    "https://example.com/mocks",
  );
  for (const wrong of [
    "",
    "mocks.example.com",
    "ftp://example.com",
    "http://",
    "http://me:secret@example.com",
    "http://example.com?a=1",
    "http://example.com/#a",
  ]) {
    expect(readServerUrl(wrong)).toBeUndefined();
  }
  const open = methodParams["remote.open"];
  const token = null;
  expect(open.safeParse({ path: "http://a.test", token }).success).toBe(true);
  expect(open.safeParse({ path: "http://a.test/", token }).success).toBe(false);
  expect(open.safeParse({ path: "/a", token }).success).toBe(false);
});

it("knows when a token would travel without encryption", () => {
  expect(sendsTokenInClear("http://mocks.example.com:4100")).toBe(true);
  for (const safe of [
    "https://mocks.example.com",
    "http://localhost:4100",
    "http://127.0.0.1:4100",
    "http://[::1]:4100",
  ]) {
    expect(sendsTokenInClear(safe)).toBe(false);
  }
});
