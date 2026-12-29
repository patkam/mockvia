import pluralize from "pluralize";
import { withVersion } from "./conditions.js";
import type { Method, MockFile } from "./mock-file.js";
import { freeId, slug } from "./names.js";
import type { ProjectFile } from "./project-file.js";
import {
  defaultStateKey,
  isStateItem,
  type StateItem,
  type StateProblem,
  stateItemsProblems,
} from "./state-items.js";
import { urlPathProblem } from "./url-path.js";

export type ResourceSettings = NonNullable<ProjectFile["resources"]>[string];
export type ResourceData = Record<string, StateItem | StateItem[]>;

export interface ResourceFile extends ResourceSettings {
  name: string;
  file: string;
  seed: ResourceData;
}

export interface ResourceCollection {
  name: string;
  store: string;
  isSingle: boolean;
}

export const resourceResponse = "resource";
export const mostResourceItems = 100_000;
export const resourceRules = {
  key: defaultStateKey,
  limit: mostResourceItems,
} as const;

const ownKeys = new Set(["$schema"]);
const label = { th: "ข้อมูลใน resource", en: "Resource data" };

export const foreignKeyOf = (collection: string) =>
  `${pluralize.singular(collection)}Id`;

export const collectionFor = (single: string) => pluralize.plural(single);

function lastNumber(items: readonly unknown[]): number {
  return items.reduce<number>((last, item) => {
    const id = isStateItem(item) ? item[defaultStateKey] : undefined;
    return typeof id === "number" && id > last ? id : last;
  }, 0);
}

function withIds(items: readonly unknown[]): unknown[] {
  let last = lastNumber(items);
  return items.map((item) => {
    if (!isStateItem(item)) return item;
    const { [defaultStateKey]: id } = item;
    if (id !== undefined && id !== null) return item;
    last += 1;
    return { ...item, [defaultStateKey]: last };
  });
}

function nameProblem(name: string): string | undefined {
  if (!/^[^/:*]+$/.test(name)) {
    return `ใช้ "${name}" เป็นชื่อ collection ไม่ได้ เพราะว่างหรือมี / : * อยู่ในชื่อ`;
  }
  return urlPathProblem(`/${name}`);
}

export function readResourceData(value: unknown): {
  data: ResourceData;
  problems: StateProblem[];
} {
  if (!isStateItem(value)) {
    const message =
      'ต้องเป็น object ที่แต่ละ key เป็นชื่อ collection เช่น { "posts": [{ "id": 1 }] }';
    return { data: {}, problems: [{ path: [], message }] };
  }
  const data: ResourceData = {};
  const problems: StateProblem[] = [];
  for (const [name, content] of Object.entries(value)) {
    if (ownKeys.has(name)) continue;
    const message = nameProblem(name);
    if (message !== undefined) {
      problems.push({ path: [name], message });
    } else if (Array.isArray(content)) {
      const items = withIds(content);
      const found = stateItemsProblems(items, resourceRules);
      problems.push(
        ...found.map((problem) => ({
          ...problem,
          path: [name, ...problem.path],
        })),
      );
      data[name] = items as StateItem[];
    } else if (isStateItem(content)) {
      data[name] = content;
    } else {
      problems.push({
        path: [name],
        message: `"${name}" ต้องเป็นรายการ (collection) หรือ object (ข้อมูลเดี่ยว)`,
      });
    }
  }
  return { data, problems };
}

export function resourceCollections({
  name,
  seed,
}: Pick<ResourceFile, "name" | "seed">): ResourceCollection[] {
  return Object.entries(seed).map(([collection, content]) => ({
    name: collection,
    store: `${name}.${collection}`,
    isSingle: !Array.isArray(content),
  }));
}

export function nextNumber(items: readonly StateItem[]): number | undefined {
  const last = lastNumber(items);
  const isText = typeof items[0]?.[defaultStateKey] === "string";
  return last === 0 && isText ? undefined : last + 1;
}

function endpointsOf({
  prefix = "",
  seed,
}: ResourceFile): [method: Method, url: string][] {
  return Object.entries(seed).flatMap(([name, content]) => {
    const all = `${prefix}/${name}`;
    if (!Array.isArray(content)) {
      return (["GET", "PUT", "PATCH"] as const).map(
        (method): [Method, string] => [method, all],
      );
    }
    const one = `${all}/:id`;
    const key = foreignKeyOf(name);
    const nested = Object.entries(seed).flatMap(
      ([other, items]): [Method, string][] =>
        Array.isArray(items) && items.some((item) => Object.hasOwn(item, key))
          ? [["GET", `${one}/${other}`]]
          : [],
    );
    return [
      ["GET", all],
      ["POST", all],
      ["GET", one],
      ["PUT", one],
      ["PATCH", one],
      ["DELETE", one],
      ...nested,
    ];
  });
}

export function endpointKey({
  method,
  url,
  graphql,
  websocket,
}: Pick<MockFile, "method" | "url" | "graphql" | "websocket">): string {
  const text =
    typeof url === "string"
      ? url
          .split("/")
          .map((segment) => (segment.startsWith(":") ? ":" : segment))
          .join("/")
      : `regex ${url.regex} ${url.ignoreCase ?? false}`;
  if (websocket) return `WS ${text}`;
  if (!graphql) return `${method} ${text}`;
  const { type, operation, field } = graphql;
  return `${method} ${text} ${JSON.stringify([type, operation, field])}`;
}

export interface ResourceRoute {
  resource: string;
  mock: MockFile;
}

export function resourceRoutes(
  resources: readonly ResourceFile[],
  written: readonly MockFile[],
): ResourceRoute[] {
  const known = new Set(written.map(endpointKey));
  const takenIds = written.map(({ id }) => id);
  return resources.flatMap((resource) =>
    endpointsOf(resource).flatMap(([method, url]) => {
      const key = endpointKey({ method, url });
      if (known.has(key)) return [];
      known.add(key);
      const id = freeId(slug(`${method}-${url}`), takenIds);
      takenIds.push(id);
      const mock = withVersion({
        id,
        method,
        url,
        default: resourceResponse,
        responses: {
          [resourceResponse]: { label, resource: resource.name },
        },
      });
      return [{ resource: resource.name, mock }];
    }),
  );
}

export function writtenMocks({
  mocks,
  generated,
}: {
  mocks: readonly MockFile[];
  generated: readonly ResourceRoute[];
}): MockFile[] {
  const ids = new Set(generated.map(({ mock }) => mock.id));
  return mocks.filter((mock) => !ids.has(mock.id));
}

export function withRoutes(
  resources: readonly ResourceFile[],
  written: readonly MockFile[],
): { mocks: MockFile[]; generated: ResourceRoute[] } {
  const generated = resourceRoutes(resources, written);
  return {
    mocks: [...written, ...generated.map(({ mock }) => mock)],
    generated,
  };
}

export const sampleResourceData = {
  posts: [
    { id: 1, title: "First post", author: "somchai", views: 120 },
    { id: 2, title: "Trying Mockvia", author: "malee", views: 45 },
    { id: 3, title: "Latest post", author: "somchai", views: 8 },
  ],
  comments: [
    { id: 1, body: "Great", postId: 1 },
    { id: 2, body: "Thank you", postId: 1 },
    { id: 3, body: "Tried it", postId: 2 },
  ],
  profile: { name: "malee" },
} satisfies ResourceData;

export function repeatedEndpoint(
  resources: readonly ResourceFile[],
): { url: string; resources: [string, string] } | undefined {
  const owners = new Map<string, string>();
  for (const resource of resources) {
    for (const [method, url] of endpointsOf(resource)) {
      const key = endpointKey({ method, url });
      const owner = owners.get(key);
      if (owner !== undefined && owner !== resource.name) {
        return { url, resources: [owner, resource.name] };
      }
      owners.set(key, resource.name);
    }
  }
  return undefined;
}

export function isDbFile(value: unknown): value is StateItem {
  if (!isStateItem(value)) return false;
  const contents = Object.entries(value).filter(([key]) => !ownKeys.has(key));
  return (
    contents.length > 0 &&
    contents.every(([, item]) => item !== null && typeof item === "object")
  );
}
