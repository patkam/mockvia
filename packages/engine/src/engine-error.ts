export type EngineErrorCode =
  | "MOCK_NOT_FOUND"
  | "MATCHER_NOT_FOUND"
  | "RESPONSE_NOT_FOUND"
  | "PRESET_NOT_FOUND"
  | "STATE_NOT_FOUND"
  | "CONNECTION_NOT_FOUND"
  | "STATE_ITEM_INVALID"
  | "STATE_ITEM_EXISTS"
  | "STATE_FULL"
  | "QUERY_INVALID"
  | "BODY_TOO_LARGE"
  | "PROXY_FAILED"
  | "PORT_IN_USE"
  | "PORT_NOT_ALLOWED"
  | "HOST_NOT_AVAILABLE"
  | "TOKEN_REQUIRED"
  | "UNAUTHORIZED"
  | "ORIGIN_NOT_ALLOWED"
  | "SOURCE_UNAVAILABLE";

export class EngineError extends Error {
  readonly code: EngineErrorCode;

  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = "EngineError";
    this.code = code;
  }
}
