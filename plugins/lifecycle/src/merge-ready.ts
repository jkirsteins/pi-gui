import type { Exec } from "./exec.ts";
import { sessionName } from "./roles.ts";
import type { Stage } from "./stages.ts";
import { readState, writeState } from "./state.ts";

const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

interface Check {
  status?: unknown;
  conclusion?: unknown;
  state?: unknown;
}

function checkPassed(check: Check): boolean {
  // A commit status carries `state`; a check run carries `status` and `conclusion`.
  if (typeof check.state === "string") return PASSED.has(check.state);
  return check.status === "COMPLETED" && typeof check.conclusion === "string"
    ? PASSED.has(check.conclusion)
    : false;
}

/** Reads `gh pr view --json state,isDraft,mergeable,statusCheckRollup` output. */
export function isMergeReady(json: string): boolean {
  let pr: {
    state?: unknown;
    isDraft?: unknown;
    mergeable?: unknown;
    statusCheckRollup?: unknown;
  };
  try {
    pr = JSON.parse(json) as typeof pr;
  } catch {
    return false;
  }
  if (!pr || pr.state !== "OPEN" || pr.isDraft !== false || pr.mergeable !== "MERGEABLE") {
    return false;
  }
  const checks = Array.isArray(pr.statusCheckRollup) ? (pr.statusCheckRollup as Check[]) : [];
  return checks.every(checkPassed);
}

/**
 * Re-checks the task's pull request in the monitor stage, stores the result, and returns the
 * lead's name. Other stages never call `gh`.
 */
export async function refreshMergeReady(
  root: string,
  task: string,
  stage: Stage,
  exec: Exec,
): Promise<string> {
  const state = readState(root) ?? { stage };
  if (stage !== "monitor")
    return sessionName("lead", task, stage, state.backlogTask, state.mergeReady);
  const result = await exec(
    "gh",
    ["pr", "view", "--json", "state,isDraft,mergeable,statusCheckRollup"],
    { cwd: root, timeoutMs: 30_000 },
  );
  const ready = result.code === 0 && isMergeReady(result.stdout);
  if (state.mergeReady !== ready) writeState(root, { ...state, mergeReady: ready });
  return sessionName("lead", task, stage, state.backlogTask, ready);
}
