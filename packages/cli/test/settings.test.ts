import { expect, it, test } from "vitest";
import { Settings, takeEnv } from "../src/settings.js";

test("secrets leave the environment that a project can read", () => {
  const env = { MOCKVIA_TOKEN: "a", MOCKVIA_GIT_TOKEN: "b", MOCKVIA_X: "c" };
  const taken = takeEnv(env);
  expect(env).toEqual({ MOCKVIA_X: "c" });
  expect(taken).toMatchObject({ MOCKVIA_TOKEN: "a", MOCKVIA_GIT_TOKEN: "b" });
});

test("an option wins over its environment variable, and empty is not set", () => {
  const env = {
    MOCKVIA_CONTROL_PORT: "1",
    MOCKVIA_PORT: " ",
    MOCKVIA_READ_ONLY: "1",
    MOCKVIA_CORS: "https://a.example, http://localhost:5173",
  };
  expect(new Settings({ "control-port": "2" }, env).port("control-port")).toBe(
    2,
  );
  const settings = new Settings({}, env);
  expect(settings.port("control-port")).toBe(1);
  expect(settings.port("port")).toBeUndefined();
  expect(settings.isOn("read-only")).toBe(true);
  expect(settings.cors()).toEqual([
    "https://a.example",
    "http://localhost:5173",
  ]);
  expect(new Settings({ cors: "false" }, env).cors()).toBe(false);
  expect(new Settings({}, {}).isOn("read-only")).toBe(false);
  expect(new Settings({ "read-only": true }, {}).isOn("read-only")).toBe(true);
});

it.each([
  ["port", (settings: Settings) => settings.port("port"), "99999"],
  ["host", (settings: Settings) => settings.host(), "http://a"],
  ["token", (settings: Settings) => settings.token("token"), "short"],
  [
    "token",
    (settings: Settings) => settings.token("token"),
    "has a space inside",
  ],
  ["cors", (settings: Settings) => settings.cors(), "a.example"],
  ["cors", (settings: Settings) => settings.cors(), "https://a.example/path"],
  ["read-only", (settings: Settings) => settings.isOn("read-only"), "maybe"],
  ["public-url", (settings: Settings) => settings.url("public-url"), "mock"],
])("a wrong %s is named with its variable", (option, read, value) => {
  const name = `MOCKVIA_${option.toUpperCase().replace("-", "_")}`;
  expect(() => read(new Settings({}, { [name]: value }))).toThrow(
    `--${option} หรือ ${name}`,
  );
});
