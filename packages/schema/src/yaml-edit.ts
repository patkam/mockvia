import { isDeepStrictEqual } from "node:util";
import {
  type Document,
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  parseDocument,
  Scalar,
  stringify,
  visit,
  type YAMLMap,
  type YAMLSeq,
} from "yaml";
import { keyOf } from "./yaml-source.js";

interface Replacement {
  start: number;
  end: number;
  text: string;
}

const inlineTypes: unknown[] = [
  Scalar.PLAIN,
  Scalar.QUOTE_DOUBLE,
  Scalar.QUOTE_SINGLE,
];

function writeScalar(value: unknown): string {
  return typeof value === "string" && /[,[\]{}\n]/.test(value)
    ? JSON.stringify(value)
    : stringify(value, { lineWidth: 0 }).trimEnd();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

class DocumentEditor {
  readonly replacements: Replacement[] = [];
  onlyReplacements = true;
  readonly #document: Document;

  constructor(document: Document) {
    this.#document = document;
  }

  update(node: unknown, next: unknown): unknown {
    if (isNode(node)) {
      if (isDeepStrictEqual(node.toJS(this.#document), next)) return node;
      if (isMap(node) && isObject(next)) return this.#updateMap(node, next);
      if (isSeq(node) && Array.isArray(next))
        return this.#updateSeq(node, next);
      if (isScalar(node) && (next === null || typeof next !== "object")) {
        return this.#updateScalar(node, next);
      }
    }
    return this.#create(next);
  }

  #create(value: unknown) {
    this.onlyReplacements = false;
    return this.#document.createNode(value);
  }

  #updateScalar(node: Scalar, next: unknown): Scalar {
    const [start, end] = node.range ?? [0, 0];
    if (inlineTypes.includes(node.type) && end > start) {
      this.replacements.push({ start, end, text: writeScalar(next) });
    } else {
      this.onlyReplacements = false;
    }
    node.value = next;
    return node;
  }

  #updateMap(map: YAMLMap, next: Record<string, unknown>): YAMLMap {
    const kept = map.items.filter((pair) => Object.hasOwn(next, keyOf(pair)));
    if (kept.length < map.items.length) this.onlyReplacements = false;
    map.items = kept;
    for (const pair of kept) {
      pair.value = this.update(pair.value, next[keyOf(pair)]);
    }
    const known = new Set(kept.map(keyOf));
    for (const [key, value] of Object.entries(next)) {
      if (!known.has(key)) {
        map.add(this.#document.createPair(key, this.#create(value)));
      }
    }
    return map;
  }

  #updateSeq(seq: YAMLSeq, next: readonly unknown[]): YAMLSeq {
    const unused: unknown[] = [...seq.items];
    const items = next.map((item, index) => {
      const from =
        isObject(item) && "id" in item
          ? unused.findIndex((old) => isMap(old) && old.get("id") === item.id)
          : index;
      const old = unused[from];
      if (old !== undefined) unused[from] = undefined;
      return this.update(old, item);
    });
    const sameItems =
      items.length === seq.items.length &&
      items.every((item, index) => item === seq.items[index]);
    if (!sameItems) this.onlyReplacements = false;
    seq.items = items;
    return seq;
  }
}

function hasAlias(document: Document): boolean {
  let found = false;
  visit(document, (_key, node) => {
    if (isAlias(node)) found = true;
    return found ? visit.BREAK : undefined;
  });
  return found;
}

function applyReplacements(
  text: string,
  replacements: readonly Replacement[],
): string {
  return [...replacements]
    .sort((left, right) => right.start - left.start)
    .reduce(
      (edited, { start, end, text: written }) =>
        `${edited.slice(0, start)}${written}${edited.slice(end)}`,
      text,
    );
}

export function writeYaml(value: unknown): string {
  return stringify(value, { lineWidth: 0 });
}

export function updateYaml(text: string, value: unknown): string {
  const next: unknown = JSON.parse(JSON.stringify(value));
  const document = parseDocument(text);
  if (isDeepStrictEqual(document.toJS(), next)) return text;
  if (hasAlias(document)) {
    document.contents = document.createNode(next) as never;
  } else {
    const editor = new DocumentEditor(document);
    document.contents = editor.update(document.contents, next) as never;
    if (editor.onlyReplacements) {
      const edited = applyReplacements(text, editor.replacements);
      const check = parseDocument(edited);
      if (check.errors.length === 0 && isDeepStrictEqual(check.toJS(), next)) {
        return edited;
      }
    }
  }
  const written = document.toString({ lineWidth: 0 });
  return text.includes("\r\n") ? written.replace(/\r?\n/g, "\r\n") : written;
}
