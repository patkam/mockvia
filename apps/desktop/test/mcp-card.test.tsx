// @vitest-environment jsdom
import { createHandlers } from "@mockvia/engine-host/handlers";
import { startServer } from "@mockvia/engine-host/server";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";
import { nav, openApp, openShop, region } from "./open-app.js";

const title = "ให้ Claude จัดการ mock";

it("copies the setup of the chosen Claude program", async () => {
  const { user, path } = await openShop();
  await user.click(nav("ตั้งค่า"));
  const card = within(await region(title));
  const copy = async () => {
    await user.click(
      await card.findByRole("button", { name: "คัดลอกข้อความตั้งค่า" }),
    );
    return navigator.clipboard.readText();
  };
  await waitFor(async () =>
    expect(JSON.parse(await copy())).toEqual({
      mcpServers: { mockvia: { command: "mockvia", args: ["mcp", path] } },
    }),
  );
  await user.click(card.getByText("Claude Code"));
  await user.click(card.getByRole("checkbox", { name: "ดูได้อย่างเดียว" }));
  await waitFor(async () =>
    expect(await copy()).toMatch(
      /^claude mcp add mockvia -- mockvia mcp .+ --read-only$/,
    ),
  );
});

it("asks to move the app first when it runs from a temporary place", async () => {
  const { user } = await openShop({
    platform: {
      connectEngine: async () => {
        const server = await startServer("token", (send) =>
          createHandlers("9.9.9", send, ["/Volumes/Mockvia/mockvia-node"]),
        );
        onTestFinished(server.close);
        return { port: server.port, token: "token" };
      },
    },
  });
  await user.click(nav("ตั้งค่า"));
  const card = within(await region(title));
  await card.findByText(/ย้าย Mockvia ไปไว้ใน Applications/);
  expect(card.queryByRole("button", { name: /คัดลอก/ })).toBeNull();
});

it("shows no setup when no project is open", async () => {
  const { user } = await openApp();
  await user.click(await screen.findByRole("button", { name: "ตั้งค่า" }));
  expect(screen.queryByRole("region", { name: title })).toBeNull();
});
