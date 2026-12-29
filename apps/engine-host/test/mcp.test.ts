import { expect, it } from "vitest";
import { openHost } from "./open-host.js";

it("writes the text that sets up Claude for a project", async () => {
  const { client } = await openHost();
  const ask = (path: string, isReadOnly: boolean) =>
    client.call("mcp.setup", { path, client: "claude-desktop", isReadOnly });
  const { text } = await ask("/shop", true);
  expect(JSON.parse(text)).toEqual({
    mcpServers: {
      mockvia: { command: "mockvia", args: ["mcp", "/shop", "--read-only"] },
    },
  });
  await expect(ask("http://127.0.0.1:4100", false)).rejects.toMatchObject({
    reason: "refused",
  });
});
