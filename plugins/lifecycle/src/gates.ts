import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Exec, ExecResult } from "./exec.ts";
import { parseChange } from "./spec.ts";
import { taskDir } from "./state.ts";

export interface GateResult {
  ok: boolean;
  failures: string[];
}

const result = (failures: string[]): GateResult => ({ ok: failures.length === 0, failures });
const tail = (r: ExecResult, lines = 15) =>
  `${r.stdout}\n${r.stderr}`.trim().split("\n").slice(-lines).join("\n");

export function changeDir(root: string, change: string): string {
  return join(root, "openspec", "changes", change);
}

/** Design is approvable only when the spec is valid and every scenario names a runnable check. */
export async function designToBuild(root: string, change: string, exec: Exec): Promise<GateResult> {
  const dir = changeDir(root, change);
  if (!existsSync(dir))
    return result([`OpenSpec change "${change}" does not exist at openspec/changes/${change}.`]);
  const failures: string[] = [];
  const validation = await exec("openspec", ["validate", change, "--strict"], { cwd: root });
  if (validation.code !== 0)
    failures.push(`openspec validate ${change} --strict failed:\n${tail(validation)}`);
  const { requirements } = parseChange(dir);
  const scenarios = requirements.flatMap((r) => r.scenarios);
  if (scenarios.length === 0)
    failures.push(`Change "${change}" has no scenarios, so there is nothing to verify.`);
  for (const r of requirements) {
    if (r.scenarios.length === 0)
      failures.push(`${r.file}:${r.line} requirement "${r.name}" has no scenario.`);
  }
  for (const s of scenarios) {
    if (!s.verifiedBy) {
      failures.push(
        `${s.file}:${s.line} scenario "${s.name}" has no check. Add a line: - **Verified by:** \`<command that fails when the behaviour is wrong>\``,
      );
    }
  }
  return result(failures);
}

/** Work never sits only on this machine: clean tree, branch on the remote, pull request open. */
export async function pushedState(root: string, exec: Exec): Promise<GateResult> {
  const failures: string[] = [];
  const status = await exec("git", ["status", "--porcelain"], { cwd: root });
  if (status.stdout.trim() !== "") {
    failures.push(
      `Uncommitted changes in the worktree. Commit and push them:\n${status.stdout.trimEnd()}`,
    );
  }
  const upstream = await exec(
    "git",
    ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    { cwd: root },
  );
  if (upstream.code !== 0) {
    failures.push("This branch has never been pushed. Run: git push -u origin HEAD");
    return result(failures);
  }
  const ahead = await exec("git", ["rev-list", "--count", "@{u}..HEAD"], { cwd: root });
  const count = Number(ahead.stdout.trim() || "0");
  if (count > 0) failures.push(`${count} commit(s) are not on the remote. Run: git push`);
  const pr = await exec("gh", ["pr", "view", "--json", "number,state,isDraft,url"], { cwd: root });
  if (pr.code !== 0)
    failures.push(
      "No pull request exists for this branch. Open a draft one with gh pr create --draft.",
    );
  return result(failures);
}

/** Build is finished when everything is pushed and every scenario's check passes when run now. */
export async function buildToPr(root: string, change: string, exec: Exec): Promise<GateResult> {
  const failures = [...(await pushedState(root, exec)).failures];
  const scenarios = parseChange(changeDir(root, change)).requirements.flatMap((r) => r.scenarios);
  const seen = new Map<string, ExecResult>();
  for (const s of scenarios) {
    if (!s.verifiedBy) {
      failures.push(`${s.file}:${s.line} scenario "${s.name}" has no check.`);
      continue;
    }
    let run = seen.get(s.verifiedBy);
    if (!run) {
      run = await exec("bash", ["-lc", s.verifiedBy], { cwd: root, timeoutMs: 30 * 60 * 1000 });
      seen.set(s.verifiedBy, run);
    }
    if (run.code !== 0) {
      failures.push(
        `Scenario "${s.name}" fails: \`${s.verifiedBy}\` exited ${run.code}.\n${tail(run)}`,
      );
    }
  }
  return result(failures);
}

/** The review log lists findings as `- [ ] BLOCKING: ...` until they are closed with `[x]`. */
export function reviewClear(root: string): GateResult {
  const path = join(taskDir(root), "review-log.md");
  if (!existsSync(path))
    return result(["No review log at .pi/task/review-log.md, so no review has been recorded."]);
  const open = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => /^\s*-\s*\[ \]\s*BLOCKING\b/i.test(line));
  return result(
    open.map((line) => `Open blocking finding: ${line.replace(/^\s*-\s*\[ \]\s*/, "")}`),
  );
}

export async function merged(root: string, exec: Exec): Promise<GateResult> {
  const pr = await exec("gh", ["pr", "view", "--json", "state"], { cwd: root });
  let state = "";
  try {
    state = String((JSON.parse(pr.stdout) as { state?: unknown }).state ?? "");
  } catch {
    state = "";
  }
  return result(
    state === "MERGED"
      ? []
      : [`The pull request is not merged (state: ${state || "unknown"}). Only the user merges.`],
  );
}
