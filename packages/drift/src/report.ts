import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MockFile } from "@mockvia/schema";
import { z } from "zod";
import type { Against, Finding } from "./check.js";
import { isDrift } from "./compare.js";

const folderName = ".mockvia";
const fileName = "drift.json";

const changeSchema = z.object({
  kind: z.enum(["added", "removed", "type"]),
  path: z.string(),
  mock: z.string().optional(),
  real: z.string().optional(),
  isOptional: z.literal(true).optional(),
});

const checkSchema = z.object({
  result: z.enum(["same", "changed", "unchecked"]),
  changes: z.array(changeSchema),
  reason: z.string().optional(),
  checkedAt: z.string(),
  digest: z.string(),
  lastDifference: z.string().optional(),
});

const reportSchema = z.object({
  version: z.literal(1),
  mocks: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        openapi: checkSchema.optional(),
        live: checkSchema.optional(),
      }),
    ),
  ),
});

export type DriftReport = z.infer<typeof reportSchema>;
type SavedCheck = z.infer<typeof checkSchema>;

export interface Check extends Finding {
  checkedAt: string;
}

export interface ResponseDrift {
  mock: string;
  response: string;
  against: Against;
  check: Check;
}

const empty = (): DriftReport => ({ version: 1, mocks: {} });

const hashOf = (parts: unknown) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

function digestOf(mock: MockFile, id: string): string {
  const { method, url, matchers = [], default: fallback, check } = mock;
  const wired = matchers.filter(({ response }) => response === id);
  const parts = [
    method,
    url,
    mock.responses[id],
    wired,
    fallback === id,
    check,
  ];
  return hashOf(parts);
}

function differenceIn(check: SavedCheck | undefined): string | undefined {
  if (check?.result !== "changed") return check?.lastDifference;
  const { reason, changes } = check;
  return hashOf([reason, changes.filter(isDrift)]);
}

export async function readReport(folder: string): Promise<DriftReport> {
  try {
    const text = await readFile(join(folder, folderName, fileName), "utf8");
    return reportSchema.parse(JSON.parse(text));
  } catch {
    return empty();
  }
}

async function writeReport(folder: string, report: DriftReport): Promise<void> {
  const own = join(folder, folderName);
  await mkdir(own, { recursive: true });
  await writeFile(join(own, ".gitignore"), "*\n");
  const file = join(own, fileName);
  const written = `${file}.${process.pid}.tmp`;
  await writeFile(written, `${JSON.stringify(report, undefined, 2)}\n`);
  await rename(written, file);
}

export function currentDrifts(
  { mocks: checked }: DriftReport,
  mocks: readonly MockFile[],
): ResponseDrift[] {
  return mocks.flatMap((mock) =>
    Object.keys(mock.responses).flatMap((response) =>
      (["openapi", "live"] as const).flatMap((against) => {
        const saved = checked[mock.id]?.[response]?.[against];
        if (saved?.digest !== digestOf(mock, response)) return [];
        const { digest: _digest, lastDifference: _last, ...check } = saved;
        return [{ mock: mock.id, response, against, check: check as Check }];
      }),
    ),
  );
}

function withDrifts(
  report: DriftReport,
  mocks: readonly MockFile[],
  drifts: readonly ResponseDrift[],
): DriftReport {
  const next = empty();
  for (const { id, responses } of mocks) {
    next.mocks[id] = Object.fromEntries(
      Object.keys(responses).map((name) => [
        name,
        { ...report.mocks[id]?.[name] },
      ]),
    );
  }
  for (const { mock: id, response, against, check } of drifts) {
    const mock = mocks.find((item) => item.id === id) as MockFile;
    const checks = next.mocks[id]?.[response] as Record<string, unknown>;
    const lastDifference =
      check.result === "unchecked"
        ? differenceIn(report.mocks[id]?.[response]?.[against])
        : undefined;
    checks[against] = {
      ...check,
      digest: digestOf(mock, response),
      ...(lastDifference !== undefined && { lastDifference }),
    };
  }
  return next;
}

const lastSaves = new Map<string, Promise<unknown>>();

function inTurn<Result>(
  folder: string,
  run: () => Promise<Result>,
): Promise<Result> {
  const running = (lastSaves.get(folder) ?? Promise.resolve()).then(run);
  const settled = running
    .catch(() => undefined)
    .then(() => {
      if (lastSaves.get(folder) === settled) lastSaves.delete(folder);
    });
  lastSaves.set(folder, settled);
  return running;
}

export function saveDrifts(
  folder: string,
  mocks: readonly MockFile[],
  drifts: readonly ResponseDrift[],
): Promise<boolean> {
  return inTurn(folder, async () => {
    const before = await readReport(folder);
    const after = withDrifts(before, mocks, drifts);
    await writeReport(folder, after);
    return drifts.some(({ mock, response, against }) => {
      const [old, now] = [before, after].map(({ mocks: checked }) =>
        differenceIn(checked[mock]?.[response]?.[against]),
      );
      return old !== now;
    });
  });
}
