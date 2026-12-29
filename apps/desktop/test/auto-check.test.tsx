// @vitest-environment jsdom
import { writeFile } from "node:fs/promises";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { readSavedState } from "../src/app/saved-state.js";
import {
  button,
  folder,
  nav,
  openApp,
  openShop,
  region,
  retype,
  shopFiles,
} from "./open-app.js";

const api = (...required: string[]) =>
  JSON.stringify({
    openapi: "3.0.3",
    info: { title: "Shop", version: "1" },
    paths: {
      "/user": {
        get: {
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required,
                    properties: {
                      name: { type: "string" },
                      age: { type: "integer" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

const files = {
  "mockvia.yaml": "name: shop\nopenapi: api.json\n",
  "routes/user.yaml":
    "id: user\nmethod: GET\nurl: /user\ndefault: ok\nresponses: { ok: { body: { name: Bob } } }\n",
};

const autoCard = async () => within(await region("ตรวจ mock เก่าให้เอง"));
const autoTick = async () =>
  (await autoCard()).getByLabelText<HTMLInputElement>("ตรวจ mock เก่าให้เอง");
const openDrift = async (user: { click(at: Element): Promise<void> }) => {
  await waitFor(() =>
    expect(nav("ตรวจ mock เก่า")).toHaveProperty("disabled", false),
  );
  await user.click(nav("ตรวจ mock เก่า"));
};

test("an outdated mock is told once, and leads to the differences", async () => {
  const path = await folder({ ...files, "api.json": api("age") });
  const other = await folder(shopFiles);
  const { user, calls } = await openApp({ projects: [path, other] });
  await waitFor(() =>
    expect(calls.notifications).toEqual([
      {
        title: "มี mock เก่า 1 ตัว",
        body: "ผลตรวจของ shop เปลี่ยนจากครั้งก่อน กดเพื่อดูความต่าง",
        path,
      },
    ]),
  );
  await user.click(await button("mock เก่า 1 ตัว"));
  await region("GET /user");

  await user.click(nav("Preset"));
  calls.clickNotification("/gone");
  expect(screen.queryByRole("region", { name: "GET /user" })).toBeNull();
  calls.clickNotification(path);
  await region("GET /user");

  await user.click(await autoTick());
  await user.click(await autoTick());
  await waitFor(() =>
    expect(calls.saved).toMatchObject({
      projects: [{ path, autoCheck: { isOn: true } }, { path: other }],
    }),
  );
  expect(calls.notifications).toHaveLength(1);
});

test("mocks that match again are told too", async () => {
  const path = await folder({ ...files, "api.json": api("age") });
  const first = await openApp({ projects: [path] });
  await waitFor(() => expect(first.calls.notifications).toHaveLength(1));
  first.unmount();
  await writeFile(`${path}/api.json`, api("name"));
  const { calls } = await openApp({ projects: [path] });
  await waitFor(() =>
    expect(calls.notifications).toMatchObject([{ title: "ไม่มี mock เก่าแล้ว" }]),
  );
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /mock เก่า \d/ })).toBeNull(),
  );
});

test("the automatic check is set for this computer and can be off", async () => {
  const { user, calls, path, read, write } = await openShop();
  await openDrift(user);
  const hours = (await autoCard()).getByLabelText<HTMLInputElement>(
    "ตรวจตอนเปิดโปรเจกต์ และทุกกี่ชั่วโมง",
  );
  expect(hours.value).toBe("24");
  await retype(user, hours, "0");
  await screen.findByText("ใส่จำนวนเต็ม 1 ถึง 720");
  await retype(user, hours, "6");
  await user.keyboard("{Enter}");
  const live = (await autoCard()).getByLabelText<HTMLInputElement>(
    "เทียบกับ API จริงด้วย",
  );
  expect(live.checked).toBe(false);
  await user.click(live);
  await waitFor(() =>
    expect(calls.saved).toMatchObject({
      projects: [
        { path, autoCheck: { isOn: true, everyHours: 6, live: true } },
      ],
    }),
  );
  await user.click(await autoTick());
  expect(screen.queryByLabelText("เทียบกับ API จริงด้วย")).toBeNull();
  expect(await read("mockvia.yaml")).toBe(shopFiles["mockvia.yaml"]);

  await write("mockvia.yaml", "name: shop\nopenapi: none.json\n");
  await screen.findByText("none.json");
  await user.click(await autoTick());
  await screen.findByText(/^ตรวจเองเมื่อ .* ไม่สำเร็จ$/);
  await write("none.json", api("name"));
  await user.click(await button("เทียบกับ OpenAPI"));
  await waitFor(() =>
    expect(screen.queryByText(/^ตรวจเองเมื่อ .* ไม่สำเร็จ$/)).toBeNull(),
  );
  expect(calls.notifications).toEqual([]);
});

test("a saved setting that cannot be read does not lose the projects", () => {
  const project = { path: "/shop", name: "shop" };
  const autoCheck = { isOn: true, everyHours: 0, live: false };
  expect(
    readSavedState({ projects: [{ ...project, autoCheck }] }).projects,
  ).toMatchObject([project]);
});
