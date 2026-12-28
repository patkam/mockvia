import { isStateItem, type StateItem } from "@mockvia/schema";
import { EngineError } from "./engine-error.js";

interface SingleFile {
  name: string;
  seed: StateItem;
}

export class SingleStore {
  readonly name: string;
  readonly count = 1;
  readonly #changed: () => void;
  #seed: StateItem;
  #value: StateItem;

  constructor({ name, seed }: SingleFile, changed: () => void = () => {}) {
    this.name = name;
    this.#seed = seed;
    this.#value = seed;
    this.#changed = changed;
  }

  get value(): StateItem {
    return this.#value;
  }

  set value(value: StateItem) {
    this.#value = value;
    this.#changed();
  }

  startsLike({ seed }: SingleFile): boolean {
    return JSON.stringify(seed) === JSON.stringify(this.#seed);
  }

  startFrom(seed: StateItem): void {
    this.#seed = seed;
  }

  copy(): SingleStore {
    return new SingleStore({ name: this.name, seed: this.#value });
  }

  list(): StateItem[] {
    return [this.#value];
  }

  reset(): void {
    this.value = this.#seed;
  }

  replace(items: unknown): void {
    const [item, ...others] = Array.isArray(items) ? items : [];
    if (!isStateItem(item) || others.length > 0) {
      throw new EngineError(
        "STATE_ITEM_INVALID",
        `"${this.name}" เป็นข้อมูลเดี่ยว ต้องเป็นรายการที่มี object หนึ่งตัว`,
      );
    }
    this.value = structuredClone(item);
  }
}
