import {
  type Document,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  type Pair,
  parseDocument,
  type YAMLError,
} from "yaml";
import { type Diagnostic, MockviaError } from "./diagnostics.js";

export type Path = readonly PropertyKey[];

function describeYamlError({ code, message }: YAMLError): string {
  if (code === "DUPLICATE_KEY") return "มี key นี้ซ้ำในชุดเดียวกัน ให้ลบหรือเปลี่ยนชื่อ";
  if (code === "TAB_AS_INDENT") return "ย่อหน้าด้วย tab ไม่ได้ ให้ใช้ช่องว่าง";
  return `YAML ผิดรูปแบบ: ${message}`;
}

export class YamlSource {
  readonly file: string;
  readonly document: Document.Parsed;
  readonly value: unknown;
  readonly #lines = new LineCounter();

  constructor(file: string, text: string) {
    this.file = file;
    this.document = parseDocument(text, {
      lineCounter: this.#lines,
      prettyErrors: false,
    });
    const [error] = this.document.errors;
    if (error) {
      throw new MockviaError([
        {
          file,
          ...this.#position(error.pos[0]),
          message: describeYamlError(error),
        },
      ]);
    }
    try {
      this.value = this.document.toJS();
    } catch (error) {
      const { message } = error as Error;
      throw new MockviaError([{ file, message: `YAML ผิดรูปแบบ: ${message}` }]);
    }
  }

  at(path: Path, message: string): Diagnostic {
    return { file: this.file, ...this.#locate(path, false), message };
  }

  atKey(path: Path, message: string): Diagnostic {
    return { file: this.file, ...this.#locate(path, true), message };
  }

  #position(offset: number) {
    const { line, col } = this.#lines.linePos(offset);
    return { line: Math.max(line, 1), column: Math.max(col, 1) };
  }

  #locate(path: Path, preferKey: boolean) {
    let node: unknown = this.document.contents;
    let offset = startOf(node) ?? 0;
    for (const [index, segment] of path.entries()) {
      const pair = isMap(node)
        ? node.items.find((item) => keyOf(item) === String(segment))
        : undefined;
      const next = isSeq(node) ? node.items[Number(segment)] : pair?.value;
      if (!pair && next === undefined) break;
      const keyStart = startOf(pair?.key);
      const isKey = preferKey && index === path.length - 1;
      offset = (isKey ? keyStart : startOf(next)) ?? keyStart ?? offset;
      node = next;
    }
    return this.#position(offset);
  }
}

export function keyOf(pair: Pair): string {
  return isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
}

function startOf(node: unknown): number | undefined {
  return (node as Node | null | undefined)?.range?.[0];
}
