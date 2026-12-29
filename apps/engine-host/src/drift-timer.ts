import {
  type Against,
  checkUnasked,
  currentDrifts,
  readReport,
} from "@mockvia/drift";
import type { DriftFailure, DriftNews, DriftSchedule } from "@mockvia/protocol";
import { MockviaError } from "@mockvia/schema";
import type { LoadedProject } from "@mockvia/schema/project-folder";

const tickMs = 60_000;
const hourMs = 60 * tickMs;

interface Options {
  loaded(): LoadedProject | undefined;
  onChecked(news: DriftNews | null): void;
}

async function newsOf({ folder, mocks }: LoadedProject): Promise<DriftNews> {
  const outdated = currentDrifts(await readReport(folder), mocks)
    .filter(({ check }) => check.result === "changed")
    .map(({ mock }) => mock);
  return { outdated: new Set(outdated).size };
}

export class DriftTimer {
  readonly #options: Options;
  #settings: DriftSchedule | undefined;
  #timer: NodeJS.Timeout | undefined;
  #running: AbortController | undefined;
  #lastRun: number | undefined;
  #failures: DriftFailure[] = [];

  constructor(options: Options) {
    this.#options = options;
  }

  get failures(): DriftFailure[] {
    return this.#failures;
  }

  set(settings: DriftSchedule): void {
    const before = this.#settings;
    this.#settings = settings;
    if (before?.live && !settings.live) this.#abort();
    if (!before?.live && settings.live) this.#lastRun = undefined;
    this.#timer ??= setInterval(() => void this.#tick(), tickMs).unref();
    void this.#tick();
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#settings = undefined;
    this.#lastRun = undefined;
    this.#failures = [];
    this.#abort();
  }

  #abort(): void {
    this.#running?.abort();
    this.#running = undefined;
  }

  #sidesDue({ project }: LoadedProject): Against[] {
    const { everyHours, live } = this.#settings as DriftSchedule;
    const isEarly =
      this.#lastRun !== undefined &&
      Date.now() - this.#lastRun < everyHours * hourMs;
    if (isEarly) return [];
    return [
      ...((project.openapi ?? project.graphql) === undefined
        ? []
        : (["openapi"] as const)),
      ...(live && project.proxy ? (["live"] as const) : []),
    ];
  }

  async #tick(): Promise<void> {
    const loaded = this.#options.loaded();
    if (!loaded || this.#running) return;
    const sides = this.#sidesDue(loaded);
    if (sides.length === 0) return;
    const running = new AbortController();
    this.#running = running;
    this.#lastRun = Date.now();
    const failures: DriftFailure[] = [];
    let isNews = false;
    for (const against of sides) {
      try {
        const isNewsHere = await checkUnasked(loaded, against, running.signal);
        isNews ||= isNewsHere;
      } catch (error) {
        const { message } = error as Error;
        const problems =
          error instanceof MockviaError
            ? [...error.diagnostics]
            : [{ file: loaded.folder, message }];
        failures.push({ against, at: new Date().toISOString(), problems });
      }
    }
    if (this.#running !== running) return;
    const news = isNews ? await newsOf(this.#options.loaded() ?? loaded) : null;
    if (this.#running !== running) return;
    this.#running = undefined;
    this.#failures = failures;
    this.#options.onChecked(news);
  }
}
