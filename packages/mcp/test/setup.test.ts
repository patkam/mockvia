import { expect, it } from "vitest";
import { setupText } from "../src/index.js";

const app = "/Applications/Mockvia.app/Contents";
const options = {
  command: [
    `${app}/MacOS/mockvia-node`,
    `${app}/Resources/engine/dist/cli.mjs`,
  ],
  folder: "/Users/me/my $shop's",
  isReadOnly: false,
  isWindows: false,
};

it("writes the config of Claude Desktop", () => {
  const text = setupText({
    ...options,
    client: "claude-desktop",
    isReadOnly: true,
  });
  expect(JSON.parse(text)).toEqual({
    mcpServers: {
      mockvia: {
        command: options.command[0],
        args: [options.command[1], "mcp", options.folder, "--read-only"],
      },
    },
  });
});

it("writes a command for Claude Code that a shell reads as it is", () => {
  expect(setupText({ ...options, client: "claude-code" })).toBe(
    `claude mcp add mockvia -- ${options.command.join(" ")} mcp '/Users/me/my $shop'\\''s'`,
  );
  expect(
    setupText({
      client: "claude-code",
      command: ["C:\\Program Files\\Mockvia\\mockvia-node.exe"],
      folder: "C:\\shop",
      isReadOnly: true,
      isWindows: true,
    }),
  ).toBe(
    'claude mcp add mockvia -- "C:\\Program Files\\Mockvia\\mockvia-node.exe" mcp "C:\\shop" --read-only',
  );
});
