import type { LogEntry } from "@mockvia/engine";

export const isOpenSocket = ({ status, websocket }: LogEntry) =>
  status === 101 && websocket !== undefined && !websocket.closed;
