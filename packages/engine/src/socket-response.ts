import {
  defaultCloseCode,
  type MockResponse,
  type SocketMessage,
} from "@mockvia/schema";
import { compileValue, type Render } from "./render.js";
import { compileAction, type StateChange } from "./response.js";

export type SocketAction =
  | { kind: "message"; text: string }
  | { kind: "close"; code: number; reason: string }
  | { kind: "reset" }
  | { kind: "silent" };

export interface CompiledStep {
  delayMs: number;
  render: Render<SocketAction>;
}

export interface SocketResponse {
  act: Render<StateChange | undefined>;
  steps: CompiledStep[];
}

function compileStep({
  body,
  close,
  fault,
}: SocketMessage): Render<SocketAction> {
  if (close) {
    const { code = defaultCloseCode, reason = "" } = close;
    return () => ({ kind: "close", code, reason });
  }
  if (fault) {
    return () => ({ kind: fault === "reset" ? "reset" : "silent" });
  }
  const render = compileValue(body);
  return (context) => {
    const value = render(context);
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return { kind: "message", text };
  };
}

export function compileSocketResponse({
  messages = [],
  state,
}: MockResponse): SocketResponse {
  return {
    act: state ? compileAction(state) : () => undefined,
    steps: messages.map((message) => ({
      delayMs: message.delayMs ?? 0,
      render: compileStep(message),
    })),
  };
}
