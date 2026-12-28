import {
  type ResourceData,
  type ResourceFile,
  resourceCollections,
  resourceRules,
  type StateItem,
} from "@mockvia/schema";
import { SingleStore } from "./single-store.js";
import { StateStore } from "./state-store.js";

export type ResourceStore = StateStore | SingleStore;
type Settings = Pick<ResourceFile, "prefix" | "newId">;

export class Resource {
  readonly name: string;
  readonly settings: Settings;
  readonly stores: ReadonlyMap<string, ResourceStore>;
  readonly isKept: boolean;

  constructor(
    name: string,
    settings: Settings,
    stores: ReadonlyMap<string, ResourceStore>,
    isKept = false,
  ) {
    this.name = name;
    this.settings = settings;
    this.stores = stores;
    this.isKept = isKept;
  }

  static open(
    file: ResourceFile,
    before?: Resource,
    changed?: () => void,
  ): Resource {
    const stores = resourceCollections(file).map(
      ({ name, store, isSingle }): [string, ResourceStore] => {
        const seed = file.seed[name];
        const current = before?.stores.get(name);
        if (isSingle) {
          const single = { name: store, seed: seed as StateItem };
          return current instanceof SingleStore && current.startsLike(single)
            ? [name, current]
            : [name, new SingleStore(single, changed)];
        }
        const list = {
          name: store,
          ...resourceRules,
          seed: seed as StateItem[],
        };
        return current instanceof StateStore && current.startsLike(list)
          ? [name, current]
          : [name, new StateStore(list, changed)];
      },
    );
    const isKept = file.persist === true && changed !== undefined;
    return new Resource(file.name, file, new Map(stores), isKept);
  }

  get data(): ResourceData {
    return Object.fromEntries(
      [...this.stores].map(([name, store]) => [
        name,
        store instanceof SingleStore ? store.value : store.list(),
      ]),
    );
  }

  collection(name: string): StateStore | undefined {
    const store = this.stores.get(name);
    return store instanceof StateStore ? store : undefined;
  }

  copy(): Resource {
    const stores = [...this.stores].map(
      ([name, store]): [string, ResourceStore] => [name, store.copy()],
    );
    return new Resource(this.name, this.settings, new Map(stores));
  }

  reset(): void {
    if (this.isKept) return;
    for (const store of this.stores.values()) store.reset();
  }

  startFrom(data: ResourceData): void {
    for (const [name, store] of this.stores) {
      const seed = data[name];
      if (store instanceof SingleStore) store.startFrom(seed as StateItem);
      else store.startFrom(seed as StateItem[]);
    }
  }
}
