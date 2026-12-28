import type { ResponseDrift } from "@mockvia/drift";
import type { Diagnostic } from "@mockvia/schema";
import { z } from "zod";

export const defaultDriftHours = 24;
export const mostDriftHours = 720;

export const driftScheduleSchema = z.strictObject({
  everyHours: z.int().min(1).max(mostDriftHours),
  live: z.boolean(),
});

export type DriftSchedule = z.infer<typeof driftScheduleSchema>;

export interface DriftFailure {
  against: ResponseDrift["against"];
  at: string;
  problems: Diagnostic[];
}
