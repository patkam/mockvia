import {
  isStateItem,
  type StateItem,
  type StateRules,
  stateItemsProblems,
  stateKeyOf,
} from "@mockvia/schema";
import type { StateStoreFile } from "@mockvia/schema/project-folder";
import { EngineError } from "./engine-error.js";

const noChange = () => {};

export class StateStore {
  readonly name: string;
  readonly rules: StateRules;
  readonly #changed: () => void;
  #seed: readonly StateItem[];
  #items = new Map<string, StateItem>();

  constructor(
    { name, key, limit, seed }: StateStoreFile,
    changed: () => void = noChange,
  ) {
    this.name = name;
    this.rules = { key, limit };
    this.#seed = seed;
    this.#fill(seed);
    this.#changed = changed;
  }

  get count(): number {
    return this.#items.size;
  }

  startsLike({ key, limit, seed }: StateStoreFile): boolean {
    return (
      key === this.rules.key &&
      limit === this.rules.limit &&
      JSON.stringify(seed) === JSON.stringify(this.#seed)
    );
  }

  copy(): StateStore {
    const copy = new StateStore({ name: this.name, ...this.rules, seed: [] });
    copy.#items = new Map(this.#items);
    return copy;
  }

  list(): StateItem[] {
    return [...this.#items.values()];
  }

  get(key: string): StateItem | undefined {
    return this.#items.get(key);
  }

  has(key: string): boolean {
    return this.#items.has(key);
  }

  reset(): void {
    this.#fill(this.#seed);
    this.#changed();
  }

  startFrom(seed: readonly StateItem[]): void {
    this.#seed = seed;
  }

  replace(items: unknown): void {
    const [problem] = stateItemsProblems(items, this.rules);
    if (problem) {
      throw new EngineError(
        "STATE_ITEM_INVALID",
        `store "${this.name}": ${problem.message}`,
      );
    }
    this.#fill(structuredClone(items as StateItem[]));
    this.#changed();
  }

  add(item: unknown, newKey: () => string): string {
    if (!isStateItem(item)) {
      throw new EngineError(
        "STATE_ITEM_INVALID",
        `เพิ่มลง store "${this.name}" ไม่ได้ เพราะรายการต้องเป็น JSON object`,
      );
    }
    const { key, limit } = this.rules;
    const given = stateKeyOf(item, key);
    if (given === undefined && item[key] !== undefined && item[key] !== null) {
      throw new EngineError(
        "STATE_ITEM_INVALID",
        `เพิ่มลง store "${this.name}" ไม่ได้ เพราะ "${key}" ต้องเป็นข้อความหรือตัวเลข`,
      );
    }
    const id = given ?? newKey();
    if (this.#items.has(id)) {
      throw new EngineError(
        "STATE_ITEM_EXISTS",
        `store "${this.name}" มีรายการที่ "${key}" เป็น ${id} แล้ว ใช้ action update เพื่อแก้ หรือเพิ่ม matcher state: { has } เพื่อตอบแบบอื่น`,
      );
    }
    if (this.#items.size >= limit) {
      throw new EngineError(
        "STATE_FULL",
        `store "${this.name}" เต็มแล้วที่ ${limit} รายการ ให้ reset store หรือเพิ่ม limit ใน mockvia.yaml`,
      );
    }
    this.#items.set(id, given === undefined ? { ...item, [key]: id } : item);
    this.#changed();
    return id;
  }

  update(id: string, changes: unknown): boolean {
    if (!isStateItem(changes)) {
      throw new EngineError(
        "STATE_ITEM_INVALID",
        `แก้รายการใน store "${this.name}" ไม่ได้ เพราะค่าใหม่ต้องเป็น JSON object`,
      );
    }
    const item = this.#items.get(id);
    if (!item) return false;
    this.#put(id, { ...item, ...changes });
    return true;
  }

  exchange(id: string, item: StateItem): boolean {
    if (!this.#items.has(id)) return false;
    this.#put(id, item);
    return true;
  }

  remove(id: string): boolean {
    const isRemoved = this.#items.delete(id);
    if (isRemoved) this.#changed();
    return isRemoved;
  }

  clear(): void {
    this.#items.clear();
    this.#changed();
  }

  #put(id: string, item: StateItem): void {
    const { key } = this.rules;
    this.#items.set(id, { ...item, [key]: this.#items.get(id)?.[key] });
    this.#changed();
  }

  #fill(items: readonly StateItem[]): void {
    const { key } = this.rules;
    this.#items = new Map(
      items.map((item) => [stateKeyOf(item, key) as string, item]),
    );
  }
}
