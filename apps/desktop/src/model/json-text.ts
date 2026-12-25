export interface JsonProblem {
  code: "empty" | "unexpected" | "unfinished" | "extra";
  text: string;
  offset: number;
  line: number;
  column: number;
}

type TokenKind = "{" | "}" | "[" | "]" | ":" | "," | "value" | "end";

interface Token {
  kind: TokenKind;
  text: string;
  offset: number;
}

type Checked =
  | { ok: true; tokens: Token[]; lossy: boolean }
  | { ok: false; problem: JsonProblem };

export type ReadJson =
  | { ok: true; value: unknown; lossy: boolean }
  | { ok: false; problem: JsonProblem };

const space = /[ \t\r\n]*/y;
const token =
  /\{\{.*?\}\}|"(?:[^"\\\p{Cc}]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])|(?:true|false|null)(?!\w)|[{}[\]:,]/uy;
const wrongWord = /"(?:[^"\\\n]|\\.)*"?|[^\s{}[\]:,"]+|./uy;

class JsonTextError extends Error {
  readonly code: JsonProblem["code"];
  readonly token: Token;

  constructor(code: JsonProblem["code"], wrong: Token) {
    super(code);
    this.code = code;
    this.token = wrong;
  }
}

function matchAt(pattern: RegExp, text: string, offset: number) {
  pattern.lastIndex = offset;
  return pattern.exec(text)?.[0];
}

const isTemplate = ({ text }: Token) => text.startsWith("{{");

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let offset = 0;
  for (;;) {
    offset += matchAt(space, text, offset)?.length ?? 0;
    if (offset >= text.length) break;
    const found = matchAt(token, text, offset);
    if (found === undefined) {
      const wrong = matchAt(wrongWord, text, offset) as string;
      throw new JsonTextError("unexpected", {
        kind: "value",
        text: wrong,
        offset,
      });
    }
    const kind = (
      found.length === 1 && "{}[]:,".includes(found) ? found : "value"
    ) as TokenKind;
    tokens.push({ kind, text: found, offset });
    offset += found.length;
  }
  tokens.push({ kind: "end", text: "", offset: text.length });
  return tokens;
}

function checkOrder(tokens: readonly Token[]): void {
  let at = 0;
  const fail = (): never => {
    const wrong = tokens[at] as Token;
    throw new JsonTextError(
      wrong.kind === "end" ? "unfinished" : "unexpected",
      wrong,
    );
  };
  const take = (kind: TokenKind) => {
    if (tokens[at]?.kind !== kind) fail();
    at += 1;
  };
  const list = (close: "}" | "]", item: () => void) => {
    at += 1;
    if (tokens[at]?.kind !== close) {
      item();
      while (tokens[at]?.kind === ",") {
        at += 1;
        item();
      }
    }
    take(close);
  };
  const value = () => {
    const kind = tokens[at]?.kind;
    if (kind === "{") {
      list("}", () => {
        if (!tokens[at]?.text.startsWith('"')) fail();
        take("value");
        take(":");
        value();
      });
    } else if (kind === "[") list("]", value);
    else take("value");
  };
  if (tokens[0]?.kind === "end") {
    throw new JsonTextError("empty", tokens[0]);
  }
  value();
  if (tokens[at]?.kind !== "end") {
    throw new JsonTextError("extra", tokens[at] as Token);
  }
}

function isLossy({ kind, text }: Token): boolean {
  return (
    kind === "value" &&
    /^-?\d+$/.test(text) &&
    !Number.isSafeInteger(Number(text))
  );
}

function check(text: string): Checked {
  try {
    const tokens = tokenize(text);
    checkOrder(tokens);
    return { ok: true, tokens, lossy: tokens.some(isLossy) };
  } catch (error) {
    if (!(error instanceof JsonTextError)) throw error;
    const { code, token: wrong } = error;
    const before = text.slice(0, wrong.offset).split("\n");
    return {
      ok: false,
      problem: {
        code,
        text: wrong.text,
        offset: wrong.offset,
        line: before.length,
        column: (before.at(-1) as string).length + 1,
      },
    };
  }
}

export function jsonProblem(text: string): JsonProblem | undefined {
  const checked = check(text);
  return checked.ok ? undefined : checked.problem;
}

export function readJson(text: string): ReadJson {
  const checked = check(text);
  if (!checked.ok) return checked;
  const { tokens, lossy } = checked;
  const plain = tokens.map((item) =>
    isTemplate(item) ? JSON.stringify(item.text) : item.text,
  );
  return { ok: true, value: JSON.parse(plain.join("")), lossy };
}

export function formatJson(text: string): string | undefined {
  const checked = check(text);
  if (!checked.ok) return undefined;
  const { tokens } = checked;
  let depth = 0;
  let output = "";
  const newLine = () => {
    output += `\n${"  ".repeat(depth)}`;
  };
  tokens.forEach(({ kind, text: written }, index) => {
    const previous = tokens[index - 1]?.kind;
    if (kind === "}" || kind === "]") {
      depth -= 1;
      if (previous !== "{" && previous !== "[") newLine();
    } else if (previous === "{" || previous === "[" || previous === ",") {
      newLine();
    }
    output += written;
    if (kind === "{" || kind === "[") depth += 1;
    if (kind === ":") output += " ";
  });
  return output;
}

export function minifyJson(text: string): string | undefined {
  const checked = check(text);
  return checked.ok
    ? checked.tokens.map(({ text: written }) => written).join("")
    : undefined;
}

export function writeJson(value: unknown): string {
  return JSON.stringify(value, undefined, 2);
}
