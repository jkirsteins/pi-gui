import type { Exec } from "./exec.ts";
import { gitCalls } from "./git-commands.ts";

/**
 * Refuses a `git push` to a branch whose pull request is already merged or closed, so no thread
 * of a task can strand work on a finished branch. It fails open: with no pull request yet (the
 * normal first push), a detached HEAD, or `gh` failing or timing out, the push goes ahead.
 */

const GH_TIMEOUT_MS = 15_000;

/**
 * The directories the `git push` calls in a shell command run in: the `-C` directory, else the
 * directory of the last `cd` before the push in the same command, else `cwd`. An explicit
 * refspec naming another branch is not read; the checked-out branch decides. A push whose
 * repository is named by --git-dir or --work-tree is skipped.
 */
export function pushTargets(command: string, cwd: string): string[] {
  const targets: string[] = [];
  for (const call of gitCalls(command, cwd)) {
    if (call.args[0] !== "push" || call.dir === undefined) continue;
    if (!targets.includes(call.dir)) targets.push(call.dir);
  }
  return targets;
}

export type PushVerdict = { readonly allowed: true } | { readonly allowed: false; reason: string };

/** Looks up the pull requests of the branch checked out in `dir`. */
export async function pushVerdict(dir: string, exec: Exec): Promise<PushVerdict> {
  const allowed = { allowed: true } as const;
  const head = await exec("git", ["-C", dir, "branch", "--show-current"], { cwd: dir });
  const branch = head.code === 0 ? head.stdout.trim() : "";
  if (!branch) return allowed;
  const listed = await exec(
    "gh",
    ["pr", "list", "--head", branch, "--state", "all", "--json", "number,state"],
    { cwd: dir, timeoutMs: GH_TIMEOUT_MS },
  );
  if (listed.code !== 0) return allowed;
  let prs: unknown;
  try {
    prs = JSON.parse(listed.stdout);
  } catch {
    return allowed;
  }
  if (!Array.isArray(prs) || prs.length === 0) return allowed;
  const entries = prs.filter(
    (pr): pr is { number?: unknown; state?: unknown } => typeof pr === "object" && pr !== null,
  );
  if (entries.length === 0 || entries.some((pr) => pr.state === "OPEN")) return allowed;
  const finished = entries.find((pr) => pr.state === "MERGED") ?? entries[0]!;
  const how = finished.state === "MERGED" ? "merged" : "closed";
  const number = typeof finished.number === "number" ? `#${finished.number}` : "";
  return {
    allowed: false,
    reason: `Refused: the pull request ${number} of branch ${branch} is already ${how}. Nothing was pushed. Do not push to this branch again; report to your lead or the user instead.`,
  };
}

/** The reason to refuse a shell command, or undefined when it may run. */
export async function pushGuard(
  command: string,
  cwd: string,
  exec: Exec,
): Promise<string | undefined> {
  for (const dir of pushTargets(command, cwd)) {
    const verdict = await pushVerdict(dir, exec);
    if (!verdict.allowed) return verdict.reason;
  }
  return undefined;
}
