import type { MockFile, ProjectFile } from "@mockvia/schema";
import { parseMock } from "@mockvia/schema";
import type {
  LoadedProject,
  StateStoreFile,
} from "@mockvia/schema/project-folder";
import { MockEngine } from "../src/index.js";

export function mock(yaml: string): MockFile {
  return parseMock("mock.yaml", yaml).mock;
}

export function project(
  mocks: (string | MockFile)[],
  settings: Partial<ProjectFile> = {},
  stores: Partial<StateStoreFile>[] = [],
): LoadedProject {
  return {
    folder: "",
    project: { name: "test", ...settings },
    mocks: mocks.map((item) => (typeof item === "string" ? mock(item) : item)),
    stores: stores.map((store) => ({
      name: "cart",
      key: "id",
      limit: 1000,
      seed: [],
      ...store,
    })),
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
