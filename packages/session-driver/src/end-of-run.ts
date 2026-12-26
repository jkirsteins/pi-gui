import type { SessionRef } from "./types.js";

export const SLOW_END_OF_RUN_STEP_MS = 500;

export interface SlowEndOfRunStep {
  readonly sessionRef: SessionRef;
  readonly step: string;
  readonly source: string;
  readonly durationMs: number;
}
