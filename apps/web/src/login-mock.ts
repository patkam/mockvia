import type { Messages } from "./language";

export const responseIds = ["ok", "unauthorized", "server-down"] as const;
export type ResponseId = (typeof responseIds)[number];

export const statusOf: Record<ResponseId, number> = {
  ok: 200,
  unauthorized: 401,
  "server-down": 500,
};

export interface Login {
  username: string;
  password: string;
}

interface Matcher {
  id: string;
  fields: Login;
  response: ResponseId;
}

export const matchers: Matcher[] = [
  {
    id: "right-password",
    fields: { username: "user", password: "1234" },
    response: "ok",
  },
  {
    id: "wrong-password",
    fields: { username: "user", password: "12345" },
    response: "unauthorized",
  },
];
export const defaultResponse: ResponseId = "unauthorized";

export interface Answer {
  matcher: number;
  response: ResponseId;
  message: string;
}

export function answerTo(
  login: Login,
  texts: Messages["demo"]["messages"],
  forced?: ResponseId,
): Answer {
  const found = matchers.findIndex(
    ({ fields }) =>
      fields.username === login.username && fields.password === login.password,
  );
  const matcher = found < 0 ? matchers.length : found;
  const response = forced ?? matchers[matcher]?.response ?? defaultResponse;
  return {
    matcher,
    response,
    message: texts[response].replace("{{body.username}}", () => login.username),
  };
}
