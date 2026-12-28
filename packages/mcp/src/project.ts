import { readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  type LoadedProject,
  loadProject,
  projectFileName,
  routesFolderName,
} from "@mockvia/schema/project-folder";
import { createTwoFilesPatch } from "diff";
import { placeOf } from "./problems.js";

type Texts = Map<string, string | undefined>;

const nowhere = "/dev/null";

export interface Changed {
  diff: string;
  warnings: string[];
}

export const mockFileOf = (id: string) =>
  `${routesFolderName}/${basename(id)}.yaml`;

export class Project {
  readonly folder: string;
  #lastChange: Promise<unknown> = Promise.resolve();

  constructor(folder: string) {
    this.folder = folder;
  }

  read(): Promise<LoadedProject> {
    return loadProject(this.folder);
  }

  change(
    mocks: readonly string[],
    edit: (loaded: LoadedProject) => Promise<unknown>,
  ): Promise<Changed> {
    const running = this.#lastChange.then(() => this.#change(mocks, edit));
    this.#lastChange = running.catch(() => undefined);
    return running;
  }

  async #change(
    mocks: readonly string[],
    edit: (loaded: LoadedProject) => Promise<unknown>,
  ): Promise<Changed> {
    const files = [...new Set(mocks.map(mockFileOf)), projectFileName];
    const loaded = await this.read();
    const before = await this.#textsOf(files);
    try {
      await edit(loaded);
      const { warnings } = await this.read();
      const after = await this.#textsOf(files);
      return {
        diff: diffOf(before, after),
        warnings: warnings
          .map((warning) => placeOf(warning, this.folder))
          .filter((text) => files.some((file) => text.startsWith(file))),
      };
    } catch (error) {
      await this.#putBack(before);
      throw error;
    }
  }

  async #textsOf(files: readonly string[]): Promise<Texts> {
    const texts = files.map(async (file) => {
      const text = await readFile(join(this.folder, file), "utf8").catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return undefined;
          throw error;
        },
      );
      return [file, text] as const;
    });
    return new Map(await Promise.all(texts));
  }

  async #putBack(before: Texts): Promise<void> {
    const now = await this.#textsOf([...before.keys()]);
    for (const [file, text] of before) {
      if (text === now.get(file)) continue;
      const path = join(this.folder, file);
      if (text === undefined) await rm(path);
      else await writeFile(path, text);
    }
  }
}

function diffOf(before: Texts, after: Texts): string {
  return [...before]
    .filter(([file, text]) => text !== after.get(file))
    .map(([file, text]) => {
      const next = after.get(file);
      return createTwoFilesPatch(
        text === undefined ? nowhere : file,
        next === undefined ? nowhere : file,
        text ?? "",
        next ?? "",
        undefined,
        undefined,
        { context: 3 },
      ).replace(/^(Index: .*\n)?=+\n/, "");
    })
    .join("");
}
