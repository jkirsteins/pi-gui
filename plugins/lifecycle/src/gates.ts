import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { Exec, ExecResult } from "./exec.ts";
import { parseChange } from "./spec.ts";
import { planFingerprint, readPlan, type PlanFile } from "./plan.ts";
import { planPath, taskDir } from "./state.ts";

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

/** Identifies the exact delta specs of a change, so a later edit to an approved spec is noticed. */
export function specFingerprint(root: string, change: string): string {
  const dir = changeDir(root, change);
  const hash = createHash("sha256");
  const files = [...new Set(parseChange(dir).requirements.map((r) => r.file))].sort();
  for (const file of files) {
    const text = readFileSync(join(dir, file), "utf8").replace(/\s+/g, " ").trim();
    hash.update(`${file}\n${text}\n`);
  }
  return hash.digest("hex");
}

function prDraft(stdout: string): boolean | undefined {
  try {
    const draft = (JSON.parse(stdout) as { isDraft?: unknown }).isDraft;
    return typeof draft === "boolean" ? draft : undefined;
  } catch {
    return undefined;
  }
}

function prState(stdout: string): string {
  try {
    return String((JSON.parse(stdout) as { state?: unknown }).state ?? "");
  } catch {
    return "";
  }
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

/** A plain deletion of a file under openspec/changes/: the abandoned draft being removed. */
const isDraftDeletion = (line: string) =>
  (line.startsWith(" D ") || line.startsWith("D ")) &&
  line.slice(3).trim().startsWith("openspec/changes/");

const planName = (root: string) => relative(root, planPath(root));

function planProblems(root: string, plan: PlanFile): string[] {
  const name = planName(root);
  const failures: string[] = [];
  if (plan.checks.length === 0)
    failures.push(
      `${name} has no checks. Add a "## Checks" section with lines: - **Verified by:** \`<command that fails when the goal is not reached>\``,
    );
  for (const stray of plan.strays) {
    failures.push(
      `${name}:${stray.line} "${stray.text}" is in Checks but is not a check. Checks holds only lines starting in column 0: - **Verified by:** \`<command>\``,
    );
  }
  return failures;
}

/** A plan is approvable when it names runnable checks and no OpenSpec draft is left behind. */
export async function planToBuild(root: string, exec: Exec): Promise<GateResult> {
  const plan = readPlan(root);
  if (!plan) return result([`There is no plan file at ${planName(root)}.`]);
  const failures = planProblems(root, plan);
  const status = await exec(
    "git",
    ["status", "--porcelain", "--untracked-files=all", "--", "openspec"],
    {
      cwd: root,
    },
  );
  const files = status.stdout
    .split("\n")
    .filter((line) => line.trim() && !isDraftDeletion(line))
    .map((line) => line.slice(3).trim());
  if (files.length > 0)
    failures.push(
      `A Plan task has no OpenSpec change, but these files under openspec/ are uncommitted. Delete them (deleting a committed draft under openspec/changes/ is fine) or commit them on purpose:\n${files.join("\n")}`,
    );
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
  if (pr.code !== 0) {
    failures.push(
      "No pull request exists for this branch. Open a draft one with gh pr create --draft.",
    );
  } else if (prState(pr.stdout) !== "OPEN") {
    failures.push(
      `The pull request for this branch is not open (state: ${prState(pr.stdout) || "unknown"}).`,
    );
  }
  return result(failures);
}

/** Build is finished when everything is pushed and every scenario's check passes when run now. */
export async function buildToPr(
  root: string,
  change: string,
  exec: Exec,
  approvedSpec?: string,
): Promise<GateResult> {
  const dir = changeDir(root, change);
  if (!existsSync(dir))
    return result([`OpenSpec change "${change}" does not exist at openspec/changes/${change}.`]);
  const scenarios = parseChange(dir).requirements.flatMap((r) => r.scenarios);
  if (scenarios.length === 0)
    return result([`Change "${change}" has no scenarios, so there is nothing to verify.`]);
  const failures = [...(await pushedState(root, exec)).failures];
  if (approvedSpec !== undefined && specFingerprint(root, change) !== approvedSpec) {
    failures.push(
      "The change's specs changed after the design was approved. Go back to design (set_stage design) and get the changed spec approved again.",
    );
  }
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

/** Build is finished when everything is pushed and every check of the plan passes when run now. */
export async function planBuildToPr(
  root: string,
  exec: Exec,
  approvedPlan?: string,
): Promise<GateResult> {
  const plan = readPlan(root);
  if (!plan) return result([`There is no plan file at ${planName(root)}.`]);
  const problems = planProblems(root, plan);
  if (plan.checks.length === 0) return result(problems);
  const failures = [...(await pushedState(root, exec)).failures, ...problems];
  if (approvedPlan !== undefined && planFingerprint(root) !== approvedPlan) {
    failures.push(
      "The plan changed after it was approved. Go back to design (set_stage design) and get the changed plan approved again.",
    );
  }
  const seen = new Map<string, ExecResult>();
  for (const check of plan.checks) {
    let run = seen.get(check.command);
    if (!run) {
      run = await exec("bash", ["-lc", check.command], { cwd: root, timeoutMs: 30 * 60 * 1000 });
      seen.set(check.command, run);
    }
    if (run.code !== 0) {
      failures.push(
        `${planName(root)}:${check.line} check fails: \`${check.command}\` exited ${run.code}.\n${tail(run)}`,
      );
    }
  }
  return result(failures);
}

/** The pull request must be a draft to enter review. */
export async function reviewEntry(root: string, exec: Exec): Promise<GateResult> {
  const pushed = await pushedState(root, exec);
  const failures = [...pushed.failures];
  const pr = await exec("gh", ["pr", "view", "--json", "isDraft"], { cwd: root });
  const draft = pr.code === 0 ? prDraft(pr.stdout) : undefined;
  if (draft === undefined) {
    failures.push("The draft state of the pull request could not be read, so review cannot start.");
  } else if (!draft) {
    failures.push(
      "The pull request must stay a draft until review is finished. Run: gh pr ready --undo",
    );
  }
  return result(failures);
}

/** Monitor needs a clear review, everything pushed and a pull request that is marked ready. */
export async function monitorEntry(root: string, exec: Exec): Promise<GateResult> {
  const failures = [...reviewClear(root).failures, ...(await pushedState(root, exec)).failures];
  const pr = await exec("gh", ["pr", "view", "--json", "isDraft"], { cwd: root });
  const draft = pr.code === 0 ? prDraft(pr.stdout) : undefined;
  if (draft === undefined) {
    failures.push(
      "The draft state of the pull request could not be read, so monitor cannot start.",
    );
  } else if (draft) {
    failures.push("The pull request is still a draft. Run: gh pr ready");
  }
  return result(failures);
}

/** The review log lists findings as `- [ ] BLOCKING: ...` until they are closed with `[x]`. */
export function reviewClear(root: string): GateResult {
  const path = join(taskDir(root), "review-log.md");
  if (!existsSync(path))
    return result(["No review log at .pi/task/review-log.md, so no review has been recorded."]);
  // Any unchecked list item whose label is BLOCKING counts, however it is decorated, so a
  // reviewer writing `- [ ] **BLOCKING**` cannot open the gate by accident.
  const unchecked = /^\s*[-*+]\s*\[\s*\]\s*/;
  const open = readFileSync(path, "utf8")
    .split("\n")
    .filter(
      (line) => unchecked.test(line) && /^[\s*_`]*BLOCKING\b/i.test(line.replace(unchecked, "")),
    );
  return result(open.map((line) => `Open blocking finding: ${line.replace(unchecked, "")}`));
}

export async function merged(root: string, exec: Exec): Promise<GateResult> {
  const pr = await exec("gh", ["pr", "view", "--json", "state"], { cwd: root });
  const state = prState(pr.stdout);
  return result(
    state === "MERGED"
      ? []
      : [
          `The pull request is not merged (state: ${state || "unknown"}). It is merged by the user, or by the lead when the user says so.`,
        ],
  );
}

/** A task may be closed without merging when its pull request is closed or the branch never had one. */
export async function closable(root: string, exec: Exec): Promise<GateResult> {
  const pr = await exec("gh", ["pr", "view", "--json", "state"], { cwd: root });
  if (pr.code !== 0) {
    return `${pr.stdout}\n${pr.stderr}`.includes("no pull requests found")
      ? result([])
      : result([
          `The pull request state could not be read, so the task is not closed:\n${tail(pr)}`,
        ]);
  }
  const state = prState(pr.stdout);
  if (state === "CLOSED") return result([]);
  if (state === "OPEN")
    return result(["The pull request is still open. It must be closed first: gh pr close."]);
  if (state === "MERGED")
    return result([
      "The pull request is merged. Use set_stage with done without an outcome instead.",
    ]);
  return result([`The pull request state is not recognised (state: ${state || "unknown"}).`]);
}
