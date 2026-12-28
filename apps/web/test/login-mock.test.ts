import { MockEngine } from "@mockvia/engine";
import type { MockFile } from "@mockvia/schema";
import { expect, test } from "vitest";
import { type Language, messages } from "../src/language.js";
import {
  answerTo,
  defaultResponse,
  matchers,
  responseIds,
  statusOf,
} from "../src/login-mock.js";

function engineWith(language: Language): MockEngine {
  const texts = messages[language].demo.messages;
  const mock: MockFile = {
    id: "post-login",
    method: "POST",
    url: "/login",
    default: defaultResponse,
    responses: Object.fromEntries(
      responseIds.map((id) => [
        id,
        { status: statusOf[id], body: { message: texts[id] } },
      ]),
    ),
    matchers: matchers.map(({ id, fields, response }) => ({
      id,
      body: { fields: { ...fields } },
      response,
    })),
  };
  return new MockEngine({
    folder: "",
    project: { name: "website" },
    mocks: [mock],
    stores: [],
    resources: [],
    generated: [],
    warnings: [],
  });
}

const logins = [
  { username: "user", password: "1234" },
  { username: "user", password: "12345" },
  { username: "somchai", password: "1234" },
  { username: "", password: "" },
];

test.each(["th", "en"] as const)(
  "the %s demo answers like the real engine",
  (language) => {
    const engine = engineWith(language);
    for (const forced of [undefined, ...responseIds]) {
      if (forced) engine.shared.setOverride("post-login", forced);
      for (const login of logins) {
        const reply = engine.preview({
          method: "POST",
          url: "/login",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(login),
        });
        const answer = answerTo(
          login,
          messages[language].demo.messages,
          forced,
        );
        expect(statusOf[answer.response]).toBe(reply.status);
        expect(answer.response).toBe(reply.match.response);
        expect({ message: answer.message }).toEqual(
          JSON.parse(String(reply.body)),
        );
        if (!forced) {
          expect(matchers[answer.matcher]?.id).toBe(reply.match.matcher);
        }
      }
    }
  },
);
