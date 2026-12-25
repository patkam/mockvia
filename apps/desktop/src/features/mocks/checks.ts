import {
  fieldPathProblem,
  regexProblem,
  templateProblem,
} from "@mockvia/schema";
import type { Row } from "../../model/rows.js";

export const regexCheck = (row: Row) =>
  row.kind === "regex" && row.value !== ""
    ? regexProblem(row.value)
    : undefined;

export const fieldCheck = (row: Row) =>
  (row.name === "" ? undefined : fieldPathProblem(row.name)) ?? regexCheck(row);

export const templateCheck = ({ value }: Row) => templateProblem(value);

export const headerNames = [
  "Accept",
  "Accept-Language",
  "Authorization",
  "Cache-Control",
  "Content-Disposition",
  "Content-Type",
  "ETag",
  "Location",
  "Retry-After",
  "Set-Cookie",
  "User-Agent",
  "WWW-Authenticate",
  "X-Api-Key",
  "X-Request-Id",
] as const;
