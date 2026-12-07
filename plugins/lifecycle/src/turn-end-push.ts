import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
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
const IN_PROGRESS = [
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "REBASE_HEAD",
  "sequencer",
  "rebase-merge",
  "rebase-apply",
];
/** Git's own message when another process holds the index lock. */
const INDEX_LOCK_HELD = /Unable to create '[^']*index\.lock': File exists/;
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

export interface PushHold {
  checkout: string;
  branch: string;
  reason: string;
  sessionId: string;
  /** The task worktree of the thread that reported the failure. */
  worktree: string;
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

function readHolds(file: string): Record<string, PushHold> {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return typeof raw === "object" && raw !== null ? (raw as Record<string, PushHold>) : {};
  } catch {
    return {};
  }
}

function writeHolds(file: string, holds: Record<string, PushHold>): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(holds, null, 2)}\n`);
  renameSync(temporary, file);
}

async function commonDirOf(exec: Exec, cwd: string): Promise<string | undefined> {
  const result = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd,
  });
  const dir = result.code === 0 ? result.stdout.replace(/\n$/, "") : "";
  return dir || undefined;
}

const holdFileIn = (gitDir: string) => join(gitDir, "pi-lifecycle", "push-holds.json");

/** Every push hold of the repository `cwd` belongs to. */
export async function listPushHolds(exec: Exec, cwd: string): Promise<PushHold[]> {
  const gitDir = await commonDirOf(exec, cwd);
  return gitDir ? Object.values(readHolds(holdFileIn(gitDir))) : [];
}

/** The holds whose checkout is the task worktree `root`, whatever branch they name. */
export async function worktreeHolds(exec: Exec, root: string): Promise<PushHold[]> {
  const same = (path: string) => {
    try {
      return realpathSync(path) === realpathSync(root);
    } catch {
      return resolve(path) === resolve(root);
    }
  };
  return (await listPushHolds(exec, root)).filter((hold) => same(hold.checkout));
}

export type ClearResult = { cleared: true } | { cleared: false; reason: string };

/** Removes one hold. Runs in the repository's push queue, so it cannot race a turn-end push. */
export async function clearPushHold(
  exec: Exec,
  cwd: string,
  checkout: string,
  branch: string,
): Promise<ClearResult> {
  const gitDir = await commonDirOf(exec, cwd);
  if (!gitDir) return { cleared: false, reason: "This folder is not in a git repository." };
  return enqueue(gitDir, async () => {
    const file = holdFileIn(gitDir);
    const holds = readHolds(file);
    const key = holdKey(checkout, branch);
    if (!holds[key])
      return { cleared: false, reason: "No push hold matches that checkout and branch." };
    delete holds[key];
    writeHolds(file, holds);
    return { cleared: true };
  });
}

export async function turnEndPush(input: TurnEndInput): Promise<TurnEndResult> {
  const { exec, worktree } = input;
  const pathOf = async (flag: string) => {
    const result = await exec("git", ["rev-parse", "--path-format=absolute", flag], {
      cwd: worktree,
    });
    return result.code === 0 ? result.stdout.replace(/\n$/, "") : undefined;
  };
  const gitDirOfWorktree = await pathOf("--git-dir");
  const gitDir = await pathOf("--git-common-dir");
  // Only a linked worktree is a task worktree; a primary checkout is never committed in.
  if (!gitDir || !gitDirOfWorktree || gitDirOfWorktree === gitDir) return {};
  return enqueue(gitDir, async () => {
    const holdFile = holdFileIn(gitDir);
    const problems: Problem[] = [];
    for (const [dir, which] of [
      [worktree, "this task's worktree"],
      [input.primary, "the primary checkout"],
    ] as const) {
      if (which === "the primary checkout" && resolve(dir) === resolve(worktree)) continue;
      try {
        const problem = await handleCheckout(input, dir, which, holdFile);
        if (problem) problems.push(problem);
      } catch (error) {
        problems.push({
          dir,
          which,
          branch: "(unknown)",
          remote: "(unknown)",
          count: 0,
          why: "unexpected error",
          output: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return problems.length > 0 ? { report: reportText(input, problems) } : {};
  });
}

async function git(exec: Exec, dir: string, args: string[], timeoutMs?: number) {
  return exec("git", args, { cwd: dir, ...(timeoutMs ? { timeoutMs } : {}) });
}

/** The commit each push destination of `remote` has for `branch`: null when it has none. */
async function destinationShas(
  exec: Exec,
  dir: string,
  remote: string,
  branch: string,
): Promise<(string | null)[] | undefined> {
  const urls = await git(exec, dir, ["remote", "get-url", "--push", "--all", "--", remote]);
  if (urls.code !== 0) return undefined;
  const targets = urls.stdout.split("\n").filter(Boolean);
  if (targets.length === 0) return undefined;
  const shas: (string | null)[] = [];
  for (const target of targets) {
    const listed = await git(
      exec,
      dir,
      ["ls-remote", "--", target, `refs/heads/${branch}`],
      LS_REMOTE_TIMEOUT_MS,
    );
    if (listed.code !== 0) return undefined;
    const line = listed.stdout
      .split("\n")
      .map((entry) => entry.trim().split(/\s+/))
      .find(([, ref]) => ref === `refs/heads/${branch}`);
    shas.push(line?.[0] ?? null);
  }
  return shas;
}

async function handleCheckout(
  input: TurnEndInput,
  dir: string,
  which: Problem["which"],
  holdFile: string,
): Promise<Problem | undefined> {
  const { exec } = input;
  const read = async (args: string[]) => {
    const result = await git(exec, dir, args);
    return result.code === 0 ? result.stdout.trim() : undefined;
  };

  const remotes = ((await read(["remote"])) ?? "").split("\n").filter(Boolean);
  if (remotes.length === 0) return undefined;
  const midOperation = async () => {
    for (const name of IN_PROGRESS) {
      const path = await read(["rev-parse", "--git-path", name]);
      if (path && existsSync(resolve(dir, path))) return true;
    }
    return Boolean(await read(["ls-files", "--unmerged"]));
  };
  if (await midOperation()) return undefined;

  const current = (await read(["branch", "--show-current"])) ?? "";
  const detached = current === "";
  let remote: string | undefined;
  if (!detached) remote = await read(["config", "--get", `branch.${current}.remote`]);
  if (!remote)
    remote = remotes.includes("origin") ? "origin" : remotes.length === 1 ? remotes[0] : undefined;
  const branchLabel = detached ? DETACHED : current;
  const source = detached ? "HEAD" : `refs/heads/${current}`;

  // A hold ends only when the lead clears it; nothing else about the checkout is read first.
  const key = holdKey(dir, branchLabel);
  if (readHolds(holdFile)[key]) return undefined;

  const mayCommit = which === "this task's worktree" && EDITING_ROLES.has(input.role);
  let unpushed = 0;
  const fail = (why: string, output: string, count = unpushed): Problem => {
    let note = output;
    try {
      const latest = readHolds(holdFile);
      latest[key] = {
        checkout: dir,
        branch: branchLabel,
        reason: why,
        sessionId: input.sessionId,
        worktree: input.worktree,
        at: new Date().toISOString(),
      };
      writeHolds(holdFile, latest);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      note =
        `${output}\n(The hold could not be saved: ${detail}. The next turn end may report this again.)`.trim();
    }
    return {
      dir,
      which,
      branch: branchLabel,
      remote: remote ?? "(none)",
      count,
      why,
      output: note,
    };
  };

  const statusRun =
    which === "this task's worktree"
      ? await git(exec, dir, ["status", "--porcelain", "-uall"])
      : { code: 0, stdout: "", stderr: "" };
  const scanRun = await git(exec, dir, [
    "rev-list",
    "--count",
    source,
    "--not",
    remote ? `--remotes=${remote}` : "--remotes",
  ]);
  const scanned = scanRun.stdout.trim();
  if (statusRun.code !== 0 || scanRun.code !== 0 || Number.isNaN(Number(scanned))) {
    const details = [
      ["git status", statusRun],
      ["git rev-list", scanRun],
    ]
      .filter(([, run]) => (run as { code: number }).code !== 0)
      .map(([name, run]) => {
        const r = run as { code: number; stdout: string; stderr: string };
        return `${name} exited with code ${r.code}: ${lastLines(`${r.stderr}\n${r.stdout}`)}`;
      });
    return fail("could not read the repository state", details.join("\n"));
  }
  const dirty = statusRun.stdout.trim() !== "";
  unpushed = Number(scanned);

  const commits = mayCommit && dirty;
  if (!commits && unpushed === 0) return undefined;

  if (detached) {
    return unpushed > 0 ? fail("no branch is checked out", "") : undefined;
  }
  if (!remote) return fail("no remote to push to", `Remotes: ${remotes.join(", ")}`);

  const verdict = await pushVerdict(dir, exec);
  if (!verdict.allowed) return fail(verdict.reason, "");
  // The checkout may have moved on while `gh` ran; leave it for the next turn end.
  const stillSafe = async () =>
    (await read(["branch", "--show-current"])) === current && !(await midOperation());
  if (!(await stillSafe())) return undefined;

  if (commits) {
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
      if (INDEX_LOCK_HELD.test(text)) return undefined;
      return fail("commit failed", lastLines(text));
    }
  }

  // Also for a checkout that only had commits to push: an operation may have started since.
  if (!(await stillSafe())) return undefined;

  const hasUpstream =
    (await read(["rev-parse", "--abbrev-ref", "--symbolic-full-name", `${current}@{u}`])) !==
    undefined;
  const pushed = await git(
    exec,
    dir,
    [
      "push",
      "--porcelain",
      ...(hasUpstream ? [] : ["-u"]),
      "--",
      remote,
      `${source}:refs/heads/${current}`,
    ],
    PUSH_TIMEOUT_MS,
  );
  if (pushed.code === 0) return undefined;

  // Two pushes of the same commit can race: done only if every push URL has exactly the tip.
  const tip = (await read(["rev-parse", source])) ?? "";
  const shas = await destinationShas(exec, dir, remote, current);
  if (tip && shas !== undefined && shas.every((sha) => sha === tip)) return undefined;
  const after = await read(["rev-list", "--count", source, "--not", `--remotes=${remote}`]);
  return fail(
    "rejected by the remote",
    lastLines(`${pushed.stdout}\n${pushed.stderr}`),
    Number.isNaN(Number(after)) || after === undefined ? unpushed : Number(after),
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
    "This checkout is held: the plugin leaves it alone until the lead clears the hold with clear_push_hold after the user has answered. Ask the user how to proceed with ask_user. Retry, merge or discard nothing before they answer.",
  );
  return lines.join("\n");
}
