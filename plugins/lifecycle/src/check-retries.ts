import { readFileSync } from "node:fs";
import { join } from "node:path";
import { taskDir } from "./state.ts";

/** A check the PR Babysitter will start a new run for, as it records it in `check-retries.json`. */
export interface CheckRetry {
  /** The head commit whose check failed. */
  head: string;
}

/** After this many new runs the babysitter asks the user, so the check no longer waits for one. */
const TRIES = 3;

/**
 * The records by check name that still wait for a new run. A file that does not decode has none, and
 * a record says nothing about whether the check passed.
 */
export function readCheckRetries(root: string): ReadonlyMap<string, CheckRetry> {
  const records = new Map<string, CheckRetry>();
  try {
    const raw = JSON.parse(
      readFileSync(join(taskDir(root), "check-retries.json"), "utf8"),
    ) as unknown;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return records;
    for (const [name, value] of Object.entries(raw)) {
      const { head, retryAt, tries } = (value ?? {}) as Record<string, unknown>;
      if (
        typeof head === "string" &&
        head &&
        typeof retryAt === "string" &&
        Number.isFinite(Date.parse(retryAt)) &&
        Number.isInteger(tries) &&
        (tries as number) >= 0 &&
        (tries as number) < TRIES
      )
        records.set(name, { head });
    }
  } catch {
    // No record yet.
  }
  return records;
}
