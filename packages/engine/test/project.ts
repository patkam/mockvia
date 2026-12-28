import {
  type MockFile,
  type ProjectFile,
  parseMock,
  type ResourceFile,
  type ResourceSettings,
  readResourceData,
  resourceRoutes,
} from "@mockvia/schema";
import type {
  LoadedProject,
  StateStoreFile,
} from "@mockvia/schema/project-folder";
import { MockEngine } from "../src/index.js";

export function mock(yaml: string): MockFile {
  return parseMock("mock.yaml", yaml).mock;
}

export function resource(
  value: unknown,
  settings: ResourceSettings = {},
): ResourceFile {
  const { data } = readResourceData(value);
  return { name: "db", file: "db.json", seed: data, ...settings };
}

export function project(
  mocks: (string | MockFile)[],
  settings: Partial<ProjectFile> = {},
  stores: Partial<StateStoreFile>[] = [],
  resources: ResourceFile[] = [],
): LoadedProject {
  const written = mocks.map((item) =>
    typeof item === "string" ? mock(item) : item,
  );
  const generated = resourceRoutes(resources, written);
  return {
    folder: "",
    project: { name: "test", ...settings },
    mocks: [...written, ...generated.map((route) => route.mock)],
    stores: stores.map((store) => ({
      name: "cart",
      key: "id",
      limit: 1000,
      seed: [],
      ...store,
    })),
    resources,
    generated,
    warnings: [],
  };
}

export function engineOf(...args: Parameters<typeof project>): MockEngine {
  return new MockEngine(project(...args));
}

export const get = (url: string) => ({ method: "GET", url });

export const post = (url: string, body: unknown) => ({
  method: "POST",
  url,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
