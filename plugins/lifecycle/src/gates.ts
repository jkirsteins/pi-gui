import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { Exec, ExecResult } from "./exec.ts";
import { codeState, passedOnSameCode, recordRun } from "./ledger.ts";
import { parseChange, reviewBar, specFiles, type Scenario } from "./spec.ts";
import { TASK_FOLDER, planPath, taskDir } from "./state.ts";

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

/** Identifies every delta spec file and the review bar of a change folder, so a later edit to either is noticed. */
export function folderFingerprint(dir: string): string {
  const hash = createHash("sha256");
  for (const path of specFiles(join(dir, "specs")).sort()) {
    const text = readFileSync(path, "utf8").replace(/\s+/g, " ").trim();
    hash.update(`${relative(dir, path)}\n${text}\n`);
  }
  const bar = reviewBar(dir);
  if (bar !== undefined) hash.update(`design.md#review-bar\n${bar.replace(/\s+/g, " ").trim()}\n`);
  return hash.digest("hex");
}

export function specFingerprint(root: string, change: string): string {
  return folderFingerprint(changeDir(root, change));
}

/** The live change folder, or the newest archived one once `openspec archive` moved it. */
export function findChangeDir(root: string, change: string): string | undefined {
  const live = changeDir(root, change);
  if (existsSync(live)) return live;
  const archive = join(root, "openspec", "changes", "archive");
  if (!existsSync(archive)) return undefined;
  const found = readdirSync(archive)
    .filter((name) => /^\d{4}-\d{2}-\d{2}-/.test(name) && name.slice(11) === change)
    .sort()
    .pop();
  return found ? join(archive, found) : undefined;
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

function prNumber(stdout: string): number | undefined {
  try {
    const number = (JSON.parse(stdout) as { number?: unknown }).number;
    return Number.isInteger(number) && (number as number) > 0 ? (number as number) : undefined;
  } catch {
    return undefined;
  }
}

/** Above this many scenarios, design.md needs a ## Size section. */
export const SIZE_NOTE_THRESHOLD = 12;

/** Design is approvable only when the spec is valid and every scenario names a runnable check. */
export async function designToBuild(
  root: string,
  change: string,
  exec: Exec,
  options: { reviewBar?: boolean } = {},
): Promise<GateResult> {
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
  if (options.reviewBar !== false && !reviewBar(dir))
    failures.push(
      `Change "${change}" has no review bar. Add a \`## Review bar\` section to design.md that says what the scenario checks prove and what they leave out.`,
    );
  if (scenarios.length > SIZE_NOTE_THRESHOLD) {
    const designPath = join(dir, "design.md");
    const hasSize =
      existsSync(designPath) &&
      readFileSync(designPath, "utf8")
        .split("\n")
        .some((l) => l.trimEnd() === "## Size");
    if (!hasSize)
      failures.push(
        `Change "${change}" has ${scenarios.length} scenarios, more than ${SIZE_NOTE_THRESHOLD}. Add a \`## Size\` section to design.md that justifies keeping one change or proposes epic slices as backlog subtasks. The user decides.`,
      );
  }
  return result(failures);
}

/** A Plan task needs a plan file with something in it. Nothing else about it is checked. */
export function planToBuild(root: string): GateResult {
  const path = planPath(root);
  const name = relative(root, path);
  if (!existsSync(path)) return result([`There is no plan file at ${name}.`]);
  if (readFileSync(path, "utf8").trim() === "")
    return result([`The plan file ${name} is blank. Write the plan in it.`]);
  return result([]);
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

export const CHECK_TIMEOUT_MS = 30 * 60 * 1000;

export interface GateRun {
  signal?: AbortSignal;
  onProgress?: (text: string) => void;
}

export interface CheckOutcome {
  result: ExecResult;
  /** A recorded pass on the same code was returned and nothing ran. */
  reused: boolean;
  /** The run was written to the ledger. */
  recorded: boolean;
  /** Why a run was not recorded. */
  unrecordedReason?: "uncommitted" | "changed";
}

/**
 * Runs one check command through the ledger: a recorded pass on the same clean code is reused,
 * otherwise the command runs with the time limit and is recorded when the code was clean before
 * and the tree is the same after.
 */
export async function runRecordedCheck(
  root: string,
  command: string,
  exec: Exec,
  run: GateRun = {},
): Promise<CheckOutcome> {
  const before = await codeState(root, exec);
  if (before && (await passedOnSameCode(root, command, before.tree, exec)))
    return { result: { code: 0, stdout: "", stderr: "" }, reused: true, recorded: false };
  const result = await exec("bash", ["-lc", command], {
    cwd: root,
    timeoutMs: CHECK_TIMEOUT_MS,
    signal: run.signal,
  });
  if (result.killed === "abort" || run.signal?.aborted)
    return { result, reused: false, recorded: false };
  if (!before) return { result, reused: false, recorded: false, unrecordedReason: "uncommitted" };
  const after = await codeState(root, exec);
  if (!after || after.tree !== before.tree)
    return { result, reused: false, recorded: false, unrecordedReason: "changed" };
  recordRun(root, { command, exitCode: result.code, tree: before.tree });
  return { result, reused: false, recorded: true };
}

/** The commands `run_check` accepts: the change's scenario checks and the suites. */
export function acceptedChecks(
  root: string,
  change: string | undefined,
  suites: string[],
): string[] {
  const dir = change ? findChangeDir(root, change) : undefined;
  const checks = dir
    ? parseChange(dir)
        .requirements.flatMap((r) => r.scenarios)
        .flatMap((s) => (s.verifiedBy ? [s.verifiedBy] : []))
    : [];
  return [...new Set([...checks, ...suites])];
}

/** What `run_check` tells the worker about one run. */
export function checkReply(command: string, outcome: CheckOutcome): string {
  const { result } = outcome;
  if (outcome.reused)
    return `\`${command}\` passed on this code before (recorded in the gate ledger), so it did not run.`;
  if (result.killed === "abort") return `\`${command}\` was stopped. Nothing was recorded.`;
  const verdict =
    result.killed === "timeout"
      ? `failed: it timed out after ${CHECK_TIMEOUT_MS / 60000} minutes and was killed`
      : result.code === 0
        ? "passed"
        : `failed: it exited ${result.code}`;
  const note = outcome.recorded
    ? "The run was recorded, so gates and later runs on the same code can reuse it."
    : outcome.unrecordedReason === "uncommitted"
      ? "The run was not recorded: the worktree has uncommitted changes. Commit first to get a reusable run."
      : "The run was not recorded: the code changed during the run.";
  const output = tail(result);
  return `\`${command}\` ${verdict}.\n${note}${output ? `\n${output}` : ""}`;
}

/**
 * Runs each distinct check command once and returns one failure per failing scenario. A command
 * that passed on the same code is skipped, and a run on clean code is recorded in the ledger.
 */
export async function runChecks(
  root: string,
  scenarios: Scenario[],
  exec: Exec,
  run: GateRun = {},
): Promise<string[]> {
  const failures: string[] = [];
  const seen = new Map<string, ExecResult>();
  const commands = new Set(scenarios.filter((s) => s.verifiedBy).map((s) => s.verifiedBy));
  for (const s of scenarios) {
    if (run.signal?.aborted) return failures;
    if (!s.verifiedBy) {
      failures.push(`${s.file}:${s.line} scenario "${s.name}" has no check.`);
      continue;
    }
    let result = seen.get(s.verifiedBy);
    if (!result) {
      run.onProgress?.(`Check ${seen.size + 1} of ${commands.size}: ${s.verifiedBy}`);
      const outcome = await runRecordedCheck(root, s.verifiedBy, exec, run);
      result = outcome.result;
      if (result.killed === "abort" || run.signal?.aborted) {
        failures.push(`Scenario "${s.name}" fails: \`${s.verifiedBy}\` was stopped.`);
        return failures;
      }
      seen.set(s.verifiedBy, result);
    }
    if (result.killed === "abort") {
      failures.push(`Scenario "${s.name}" fails: \`${s.verifiedBy}\` was stopped.`);
      return failures;
    }
    if (result.killed === "timeout") {
      failures.push(
        `Scenario "${s.name}" fails: \`${s.verifiedBy}\` timed out after ${CHECK_TIMEOUT_MS / 60000} minutes and was killed.\n${tail(result)}`,
      );
    } else if (result.code !== 0) {
      failures.push(
        `Scenario "${s.name}" fails: \`${s.verifiedBy}\` exited ${result.code}.\n${tail(result)}`,
      );
    }
  }
  return failures;
}

/** Build is finished when everything is pushed and every scenario's check passes when run now. */
export async function buildToPr(
  root: string,
  change: string,
  exec: Exec,
  approvedSpec?: string,
  run: GateRun = {},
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
      "The change's specs changed after the design was approved (the review bar in design.md counts as part of them). Go back to design (set_stage design) and get the changed spec approved again.",
    );
  }
  failures.push(...(await runChecks(root, scenarios, exec, run)));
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

/**
 * Monitor needs a clear review, everything pushed and a pull request that is marked ready. For a
 * Spec task it also needs the approved specs and every scenario check passing on the final code.
 */
export async function monitorEntry(
  root: string,
  exec: Exec,
  spec?: { change: string; approvedSpec?: string },
  run: GateRun = {},
): Promise<GateResult> {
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
  if (spec) {
    const dir = findChangeDir(root, spec.change);
    if (!dir) {
      failures.push(
        `The change ${spec.change} was not found in openspec/changes/ or its archive, so its specs and checks cannot be read.`,
      );
    } else {
      if (spec.approvedSpec !== undefined && folderFingerprint(dir) !== spec.approvedSpec)
        failures.push(
          "The change's specs differ from the ones the user approved (the review bar in design.md counts as part of them). Have the designer write the intended text, then call amend_contract.",
        );
      failures.push(
        ...(await runChecks(
          root,
          parseChange(dir).requirements.flatMap((r) => r.scenarios),
          exec,
          run,
        )),
      );
    }
  }
  return result(failures);
}

/** The review log lists findings as `- [ ] BLOCKING: ...` until they are closed with `[x]`. */
export function reviewClear(root: string): GateResult {
  const path = join(taskDir(root), "review-log.md");
  if (!existsSync(path))
    return result([
      `No review log at ${TASK_FOLDER}review-log.md, so no review has been recorded.`,
    ]);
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

export type MergedResult = GateResult & { number?: number };

export async function merged(root: string, exec: Exec): Promise<MergedResult> {
  const pr = await exec("gh", ["pr", "view", "--json", "state,number"], { cwd: root });
  const state = prState(pr.stdout);
  const number = prNumber(pr.stdout);
  return {
    ...result(
      state === "MERGED"
        ? []
        : [
            `The pull request is not merged (state: ${state || "unknown"}). It is merged by the user, or by the lead when the user says so.`,
          ],
    ),
    ...(number !== undefined ? { number } : {}),
  };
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
