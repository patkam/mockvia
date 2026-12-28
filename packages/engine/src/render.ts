import {
  parseTemplate,
  scalarText,
  type TemplateExpression,
  type TemplateSlot,
  valuesAt,
} from "@mockvia/schema";
import type { RequestView } from "./request.js";
import type { Resource } from "./resource.js";
import type { StateStore } from "./state-store.js";
import type { Params } from "./url-pattern.js";

export interface RenderContext {
  request: RequestView;
  params: Params;
  store: StateStore | undefined;
  resource(name: string): Resource;
  now: string;
  uuid(): string;
  warn(message: string): void;
}

export type Render<Value> = (context: RenderContext) => Value;

function urlValue(text: string): string | number {
  const number = Number(text);
  return Number.isFinite(number) && String(number) === text ? number : text;
}

function urlValues(values: readonly string[]): unknown {
  const typed = values.map(urlValue);
  return typed.length === 1 ? typed[0] : typed;
}

function evaluate(
  expression: TemplateExpression,
  context: RenderContext,
): unknown {
  const { request, params, store } = context;
  switch (expression.source) {
    case "text":
      return expression.value;
    case "now":
      return context.now;
    case "uuid":
      return context.uuid();
    case "query": {
      const values = request.query.get(expression.name);
      return values && urlValues(values);
    }
    case "headers":
      return request.headers.get(expression.name.toLowerCase());
    case "params":
      return Object.hasOwn(params, expression.name)
        ? urlValue(params[expression.name] as string)
        : undefined;
    case "body": {
      const { body } = request;
      if (body.kind === "text") {
        return expression.path.length === 0 ? body.text : undefined;
      }
      return "value" in body
        ? valuesAt(body.value, expression.path)[0]
        : undefined;
    }
    case "state": {
      if (expression.read === "list") return store?.list();
      if (expression.read === "count") return store?.count;
      const key = scalarText(evaluate(expression.key, context));
      const item = key === undefined ? undefined : store?.get(key);
      return item && valuesAt(item, expression.path)[0];
    }
  }
}

function fill(slot: TemplateSlot, context: RenderContext): unknown {
  const value = evaluate(slot.expression, context);
  if (value !== undefined) return value;
  context.warn(`template ${slot.text} ไม่มีค่า`);
  return "fallback" in slot ? slot.fallback : "";
}

function asText(value: unknown): string {
  return scalarText(value) ?? JSON.stringify(value);
}

export function compileText(text: string): Render<string> {
  const parts = parseTemplate(text);
  return (context) =>
    parts
      .map((part) =>
        typeof part === "string" ? part : asText(fill(part, context)),
      )
      .join("");
}

export function compileValue(value: unknown): Render<unknown> {
  if (typeof value === "string") {
    const [first, ...others] = parseTemplate(value);
    if (others.length > 0) return compileText(value);
    return typeof first === "object"
      ? (context) => fill(first, context)
      : () => first;
  }
  if (Array.isArray(value)) {
    const items = value.map(compileValue);
    return (context) => items.map((item) => item(context));
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).map(
      ([key, item]) => [key, compileValue(item)] as const,
    );
    return (context) =>
      Object.fromEntries(entries.map(([key, item]) => [key, item(context)]));
  }
  return () => value;
}

function endsInsideString(json: string, inside: boolean): boolean {
  const quotes = json.replace(/\\./gs, "").split('"').length - 1;
  return quotes % 2 === 0 ? inside : !inside;
}

export function compileJsonText(text: string): Render<string> {
  let inside = false;
  const parts = parseTemplate(text).map((part) => {
    if (typeof part === "string") {
      inside = endsInsideString(part, inside);
      return () => part;
    }
    return inside
      ? (context: RenderContext) =>
          JSON.stringify(asText(fill(part, context))).slice(1, -1)
      : (context: RenderContext) => JSON.stringify(fill(part, context));
  });
  return (context) => parts.map((part) => part(context)).join("");
}
