import type { Exec } from "./exec.ts";
import { sessionName } from "./roles.ts";
import type { Stage } from "./stages.ts";
import { readState, writeState } from "./state.ts";

const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

interface Check {
  status?: unknown;
  conclusion?: unknown;
  state?: unknown;
  name?: unknown;
  context?: unknown;
  detailsUrl?: unknown;
}

function checkPassed(check: Check): boolean {
  // A commit status carries `state`; a check run carries `status` and `conclusion`.
  if (typeof check.state === "string") return PASSED.has(check.state);
  return check.status === "COMPLETED" && typeof check.conclusion === "string"
    ? PASSED.has(check.conclusion)
    : false;
}

/**
 * Reads `gh pr view --json number,state,isDraft,statusCheckRollup` output. A branch that is behind
 * its base or conflicts with it is still ready: the merge queue updates it, at the head.
 */
export function isMergeReady(json: string): boolean {
  let pr: { state?: unknown; isDraft?: unknown; statusCheckRollup?: unknown };
  try {
    pr = JSON.parse(json) as typeof pr;
  } catch {
    return false;
  }
  if (!pr || pr.state !== "OPEN" || pr.isDraft !== false) return false;
  const checks = Array.isArray(pr.statusCheckRollup) ? (pr.statusCheckRollup as Check[]) : [];
  return checks.every(checkPassed);
}

/** True when the pull request is open and not a draft, whatever its checks say. */
export function isOpenForMerge(json: string): boolean {
  try {
    const pr = JSON.parse(json) as { state?: unknown; isDraft?: unknown } | null;
    return pr?.state === "OPEN" && pr.isDraft === false;
  } catch {
    return false;
  }
}

/** True when the pull request is open, a check is still pending and no check failed. */
export function isCiPending(json: string): boolean {
  let pr: { state?: unknown; statusCheckRollup?: unknown };
  try {
    pr = JSON.parse(json) as typeof pr;
  } catch {
    return false;
  }
  if (!pr || pr.state !== "OPEN") return false;
  const checks = Array.isArray(pr.statusCheckRollup) ? (pr.statusCheckRollup as Check[]) : [];
  let pending = false;
  for (const check of checks) {
    if (typeof check.state === "string") {
      if (check.state === "PENDING" || check.state === "EXPECTED") pending = true;
      else if (!PASSED.has(check.state)) return false;
    } else if (check.status !== "COMPLETED") {
      pending = true;
    } else if (typeof check.conclusion !== "string" || !PASSED.has(check.conclusion)) {
      return false;
    }
  }
  return pending;
}

export interface ChecksOutcome {
  result: "passed" | "failed" | "pending";
  failed: { name: string; runId?: string; url?: string }[];
  /** The checks GitHub lists for the head commit. */
  total: number;
  /** The checks that ended, passed or not. */
  done: number;
}

/** The state of the pull request's checks, by the same rules as `isMergeReady` and `isCiPending`. */
export function checksOf(json: string): ChecksOutcome {
  let pr: { statusCheckRollup?: unknown } | null;
  try {
    pr = JSON.parse(json) as typeof pr;
  } catch {
    return { result: "pending", failed: [], total: 0, done: 0 };
  }
  const checks = Array.isArray(pr?.statusCheckRollup) ? (pr.statusCheckRollup as Check[]) : [];
  const failed: ChecksOutcome["failed"] = [];
  let pending = false;
  let done = 0;
  for (const check of checks) {
    if (
      typeof check.state === "string"
        ? check.state !== "PENDING" && check.state !== "EXPECTED"
        : check.status === "COMPLETED"
    )
      done++;
    if (typeof check.state === "string") {
      if (check.state === "PENDING" || check.state === "EXPECTED") pending = true;
      else if (!PASSED.has(check.state)) {
        failed.push({ name: typeof check.context === "string" ? check.context : "status" });
      }
    } else if (check.status !== "COMPLETED") {
      pending = true;
    } else if (typeof check.conclusion !== "string" || !PASSED.has(check.conclusion)) {
      const runId =
        typeof check.detailsUrl === "string"
          ? /\/actions\/runs\/(\d+)(?:\/|$)/.exec(check.detailsUrl)?.[1]
          : undefined;
      failed.push({
        name: typeof check.name === "string" ? check.name : "check",
        ...(runId ? { runId } : {}),
        ...(typeof check.detailsUrl === "string" ? { url: check.detailsUrl } : {}),
      });
    }
  }
  return {
    result: failed.length > 0 ? "failed" : pending ? "pending" : "passed",
    failed,
    total: checks.length,
    done,
  };
}

/** Reads the pull request number from `gh pr view --json number,...` output. */
function prNumber(json: string): number | undefined {
  try {
    const value = (JSON.parse(json) as { number?: unknown } | null)?.number;
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

function prStrings(json: string): { url?: string; base?: string } {
  try {
    const pr = JSON.parse(json) as { url?: unknown; baseRefName?: unknown } | null;
    return {
      ...(typeof pr?.url === "string" && pr.url ? { url: pr.url } : {}),
      ...(typeof pr?.baseRefName === "string" && pr.baseRefName ? { base: pr.baseRefName } : {}),
    };
  } catch {
    return {};
  }
}

export interface MergeReadiness {
  /** The lead's name for this stage and readiness. */
  name: string;
  /** Checked only in monitor; false in other stages. */
  ready: boolean;
  /** Open and not a draft: an approved merge can wait in the merge queue. False outside monitor. */
  open: boolean;
  /** The pull request's number, when `gh` was asked and printed one. */
  number?: number;
  /** The pull request's web address and base branch, when `gh` printed them. */
  url?: string;
  base?: string;
}

/**
 * Re-checks the task's pull request in the monitor stage, stores the result, and returns the
 * lead's name with the readiness and pull request number. Other stages never call `gh`.
 */
export async function refreshMergeReady(
  root: string,
  task: string,
  stage: Stage,
  exec: Exec,
  isCurrent: () => boolean = () => true,
): Promise<MergeReadiness> {
  const state = readState(root) ?? { stage };
  if (stage !== "monitor") {
    const name = sessionName(
      "lead",
      task,
      stage,
      state.backlogTask,
      state.mergeReady,
      undefined,
      state.ciPending,
    );
    return { name, ready: false, open: false };
  }
  const result = await exec(
    "gh",
    [
      "pr",
      "view",
      "--json",
      "number,state,isDraft,mergeable,mergeStateStatus,statusCheckRollup,url,baseRefName",
    ],
    { cwd: root, timeoutMs: 30_000 },
  );
  const ready = result.code === 0 && isMergeReady(result.stdout);
  const ciPending = result.code === 0 && isCiPending(result.stdout);
  // Read again: set_stage may have written the state while `gh` ran.
  const latest = readState(root) ?? state;
  // The task left monitor while `gh` ran: this result no longer applies.
  if (latest.stage !== "monitor" || !isCurrent()) {
    const name = sessionName(
      "lead",
      latest.taskName ?? task,
      latest.stage,
      latest.backlogTask,
      latest.mergeReady,
      latest.outcome,
      latest.ciPending,
    );
    return { name, ready: false, open: false };
  }
  if (latest.mergeReady !== ready || latest.ciPending !== ciPending) {
    writeState(root, { ...latest, mergeReady: ready, ciPending });
  }
  const number = result.code === 0 ? prNumber(result.stdout) : undefined;
  return {
    name: sessionName(
      "lead",
      latest.taskName ?? task,
      stage,
      latest.backlogTask,
      ready,
      undefined,
      ciPending,
    ),
    ready,
    open: result.code === 0 && isOpenForMerge(result.stdout),
    ...(number === undefined ? {} : { number }),
    ...(result.code === 0 ? prStrings(result.stdout) : {}),
  };
}
