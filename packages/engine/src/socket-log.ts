import type { Outcome, TriedMatcher } from "./engine.js";
import type { LoggedBody } from "./request-log.js";
import type { StateChange } from "./response.js";

export const mostLoggedMessages = 200;
export const mostLoggedText = 1024 * 1024;

export type SocketSide = "client" | "mock";

export interface LoggedMessage {
  time: string;
  from: SocketSide;
  kind: "message" | "close" | "reset" | "silent";
  body?: LoggedBody;
  code?: number;
  reason?: string;
  when?: "connect";
  outcome?: Outcome;
  matcher?: string;
  response?: string;
  tried?: TriedMatcher[];
  stateChange?: StateChange;
  warnings: string[];
}

export interface LoggedClose {
  code: number;
  reason: string;
  by: SocketSide;
}

export interface LoggedSocket {
  messages: LoggedMessage[];
  count: number;
  closed?: LoggedClose;
}

export function withMessage(
  socket: LoggedSocket,
  message: LoggedMessage,
): LoggedSocket {
  const messages = [...socket.messages, message].slice(-mostLoggedMessages);
  let length = 0;
  const tooOld = messages.findLastIndex(({ body }) => {
    length += body?.text.length ?? 0;
    return length > mostLoggedText;
  });
  return {
    ...socket,
    messages: messages.slice(tooOld + 1),
    count: socket.count + 1,
  };
}
