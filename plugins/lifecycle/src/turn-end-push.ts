import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Exec } from "./exec.ts";
import { pushVerdict } from "./push-guard.ts";

/**
 * Commits what a role that edits files left in the task worktree, and pushes the worktree's
 * branch and the primary checkout's branch, when a turn ends. It never rebases, forces, resets,
 * merges, checks out or discards anything. A push or commit it cannot make is returned as a
 * report and held, so nothing is retried before the user has answered.
 */

const PUSH_TIMEOUT_MS = 120_000;
const LS_REMOTE_TIMEOUT_MS = 30_000;
const DETACHED = "(detached HEAD)";
const IN_PROGRESS = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"];
const QUEUE = Symbol.for("pi-lifecycle.turn-end-push.queue");

export interface TurnEndInput {
  exec: Exec;
  /** The task worktree. */
  worktree: string;
  /** The repository's primary checkout. */
  primary: string;
  /** The thread's role; `thread` for a thread with no role. */
  role: string;
  title: string;
  sessionId: string;
}

interface Problem {
  dir: string;
  which: "this task's worktree" | "the primary checkout";
  branch: string;
  remote: string;
  count: number;
  why: string;
  output: string;
}

export interface TurnEndResult {
  /** The text for the lead, or undefined when everything that needed pushing was pushed. */
  report?: string;
}

interface HoldEntry {
  checkout: string;
  branch: string;
  head: string;
  reason: string;
  sessionId: string;
  at: string;
}

const EDITING_ROLES = new Set(["designer", "implementer", "babysitter", "thread"]);

type Queues = Map<string, Promise<unknown>>;

function enqueue<T>(key: string, job: () => Promise<T>): Promise<T> {
  const holder = globalThis as unknown as Record<symbol, Queues | undefined>;
  const queues = (holder[QUEUE] ??= new Map());
  const run = (queues.get(key) ?? Promise.resolve()).then(job, job);
  queues.set(
    key,
    run.catch(() => undefined),
  );
  return run;
}

function lastLines(text: string, count = 20): string {
  return text.trim().split("\n").slice(-count).join("\n");
}

function holdKey(checkout: string, branch: string): string {
  return `${checkout}\n${branch}`;
}

function readHolds(file: string): Record<string, HoldEntry> {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return typeof raw === "object" && raw !== null ? (raw as Record<string, HoldEntry>) : {};
  } catch {
    return {};
  }
}

function writeHolds(file: string, holds: Record<string, HoldEntry>): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(holds, null, 2)}\n`);
}

export async function turnEndPush(input: TurnEndInput): Promise<TurnEndResult> {
  const { exec, worktree } = input;
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: worktree,
  });
  if (common.code !== 0) return {};
  const gitDir = common.stdout.trim();
  return enqueue(gitDir, async () => {
    const holdFile = join(gitDir, "pi-lifecycle", "push-holds.json");
    const problems: Problem[] = [];
    for (const [dir, which] of [
      [worktree, "this task's worktree"],
      [input.primary, "the primary checkout"],
    ] as const) {
      if (which === "the primary checkout" && resolve(dir) === resolve(worktree)) continue;
      const problem = await handleCheckout(input, dir, which, holdFile);
      if (problem) problems.push(problem);
    }
    return problems.length > 0 ? { report: reportText(input, problems) } : {};
  });
}

async function git(exec: Exec, dir: string, args: string[], timeoutMs?: number) {
  return exec("git", args, { cwd: dir, ...(timeoutMs ? { timeoutMs } : {}) });
}

async function handleCheckout(
  input: TurnEndInput,
  dir: string,
  which: Problem["which"],
  holdFile: string,
): Promise<Problem | undefined> {
  const { exec } = input;
  const out = async (args: string[]) => {
    const result = await git(exec, dir, args);
    return result.code === 0 ? result.stdout.trim() : undefined;
  };

  const remotes = ((await out(["remote"])) ?? "").split("\n").filter(Boolean);
  if (remotes.length === 0) return undefined;
  for (const name of IN_PROGRESS) {
    const path = await out(["rev-parse", "--git-path", name]);
    if (path && existsSync(resolve(dir, path))) return undefined;
  }

  const current = (await out(["branch", "--show-current"])) ?? "";
  const detached = current === "";
  let remote: string | undefined;
  if (!detached) remote = await out(["config", "--get", `branch.${current}.remote`]);
  if (!remote)
    remote = remotes.includes("origin") ? "origin" : remotes.length === 1 ? remotes[0] : undefined;
  const branchLabel = detached ? DETACHED : current;

  const edits = which === "this task's worktree" && EDITING_ROLES.has(input.role);
  const dirty = edits && ((await out(["status", "--porcelain"])) ?? "") !== "";
  const countUnpushed = async () =>
    Number(
      (await out([
        "rev-list",
        "--count",
        "HEAD",
        "--not",
        remote ? `--remotes=${remote}` : "--remotes",
      ])) ?? "0",
    ) || 0;
  const unpushed = await countUnpushed();

  const holds = readHolds(holdFile);
  const key = holdKey(dir, branchLabel);
  if (holds[key]) {
    if (dirty || unpushed > 0) return undefined;
    delete holds[key];
    writeHolds(holdFile, holds);
    return undefined;
  }
  if (!dirty && unpushed === 0) return undefined;

  const head = (await out(["rev-parse", "HEAD"])) ?? "";
  const fail = (why: string, output: string, count = unpushed): Problem => {
    const latest = readHolds(holdFile);
    latest[key] = {
      checkout: dir,
      branch: branchLabel,
      head,
      reason: why,
      sessionId: input.sessionId,
      at: new Date().toISOString(),
    };
    writeHolds(holdFile, latest);
    return { dir, which, branch: branchLabel, remote: remote ?? "(none)", count, why, output };
  };

  if (detached) {
    return unpushed > 0 ? fail("no branch is checked out", "") : undefined;
  }
  if (!remote) return fail("no remote to push to", `Remotes: ${remotes.join(", ")}`);

  const verdict = await pushVerdict(dir, exec);
  if (!verdict.allowed) return fail(verdict.reason, "");

  if (dirty) {
    const added = await git(exec, dir, ["add", "-A"]);
    const committed =
      added.code === 0
        ? await git(exec, dir, [
            "commit",
            "-m",
            `chore: commit work left at the end of a ${input.role} turn`,
          ])
        : added;
    if (committed.code !== 0) {
      const text = `${committed.stdout}\n${committed.stderr}`;
      if (text.includes("index.lock")) return undefined;
      return fail("commit failed", lastLines(text));
    }
  }

  const hasUpstream =
    (await out(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])) !== undefined;
  const pushed = await git(
    exec,
    dir,
    ["push", "--porcelain", ...(hasUpstream ? [] : ["-u"]), remote, `HEAD:refs/heads/${current}`],
    PUSH_TIMEOUT_MS,
  );
  if (pushed.code === 0) return undefined;

  const local = (await out(["rev-parse", "HEAD"])) ?? "";
  const listed = await git(
    exec,
    dir,
    ["ls-remote", remote, `refs/heads/${current}`],
    LS_REMOTE_TIMEOUT_MS,
  );
  if (listed.code === 0 && local && listed.stdout.trim().split(/\s+/)[0] === local)
    return undefined;
  return fail(
    "rejected by the remote",
    lastLines(`${pushed.stdout}\n${pushed.stderr}`),
    await countUnpushed(),
  );
}

function reportText(input: TurnEndInput, problems: Problem[]): string {
  const lines = [
    "Push failed at the end of a turn. The work is kept on this machine only.",
    `- Thread: ${input.title} (${input.role === "thread" ? "no role" : input.role}, session id ${input.sessionId})`,
  ];
  for (const p of problems) {
    lines.push(
      `- Repository: ${p.dir} (${p.which})`,
      `- Branch: ${p.branch}, remote: ${p.remote}`,
      `- Commits not on the remote: ${p.count}`,
      `- Why: ${p.why}`,
    );
    if (p.output) lines.push("Git's output:", p.output);
  }
  lines.push(
    "The plugin leaves this checkout alone until it has nothing left to push. Ask the user how to proceed with ask_user. Retry, merge or discard nothing before they answer.",
  );
  return lines.join("\n");
}
