import { classNames } from "./class-names.js";

const colors: Readonly<Record<string, string>> = {
  GET: "text-passed",
  POST: "text-warning",
  PUT: "text-accent",
  PATCH: "text-accent",
  GQL: "text-accent",
  WS: "text-accent",
  DELETE: "text-failed",
};

export function MethodName({ method }: { method: string }) {
  return (
    <span
      className={classNames(
        "font-mono font-semibold text-xs",
        colors[method] ?? "text-soft",
      )}
    >
      {method}
    </span>
  );
}
