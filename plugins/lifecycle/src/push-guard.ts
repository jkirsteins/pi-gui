import { homedir } from "node:os";
import { resolve } from "node:path";
import type { Exec } from "./exec.ts";

/**
 * Refuses a `git push` to a branch whose pull request is already merged or closed, so no thread
 * of a task can strand work on a finished branch. It fails open: with no pull request yet (the
 * normal first push), a detached HEAD, or `gh` failing or timing out, the push goes ahead.
 */

const GH_TIMEOUT_MS = 15_000;
const SEPARATORS = new Set(["&&", "||", ";", "|", "&", "\n", "(", ")"]);

/** Splits a shell command into words and separators, honouring quotes and backslashes. */
function shellWords(command: string): string[] {
  const words: string[] = [];
  let word = "";
  let started = false;
  const flush = () => {
    if (started) words.push(word);
    word = "";
    started = false;
  };
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i]!;
    if (ch === "'") {
      const end = command.indexOf("'", i + 1);
      const stop = end < 0 ? command.length : end;
      word += command.slice(i + 1, stop);
      started = true;
      i = stop;
    } else if (ch === '"') {
      started = true;
      for (i += 1; i < command.length && command[i] !== '"'; i += 1) {
        if (command[i] === "\\" && i + 1 < command.length) i += 1;
        word += command[i];
      }
    } else if (ch === "\\" && i + 1 < command.length) {
      if (command[i + 1] !== "\n") word += command[i + 1];
      started = true;
      i += 1;
    } else if (ch === "\n" || ch === ";" || ch === "(" || ch === ")") {
      flush();
      words.push(ch);
    } else if (ch === "&" || ch === "|") {
      flush();
      const double = command[i + 1] === ch;
      words.push(double ? ch + ch : ch);
      if (double) i += 1;
    } else if (ch === " " || ch === "\t") {
      flush();
    } else {
      word += ch;
      started = true;
    }
  }
  flush();
  return words;
}

function expandHome(path: string): string {
  return path === "~" || path.startsWith("~/") ? homedir() + path.slice(1) : path;
}

/** The directory a `git ...` invocation pushes from, or undefined when it does not push. */
function gitPushDir(words: readonly string[], dir: string): string | undefined {
  let target = dir;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    if (word === "-C" && i + 1 < words.length) {
      target = resolve(target, expandHome(words[i + 1]!));
      i += 1;
    } else if (word === "-c" && i + 1 < words.length) {
      i += 1;
    } else if (word.startsWith("-")) {
      continue;
    } else {
      return word === "push" ? target : undefined;
    }
  }
  return undefined;
}

/**
 * The directories the `git push` calls in a shell command run in: the `-C` directory, else the
 * directory of the last `cd` before the push in the same command, else `cwd`. An explicit
 * refspec naming another branch is not read; the checked-out branch decides.
 */
export function pushTargets(command: string, cwd: string): string[] {
  const targets: string[] = [];
  let dir = cwd;
  let segment: string[] = [];
  const finish = () => {
    const gitAt = segment.findIndex((word) => word === "git" || word.endsWith("/git"));
    if (segment[0] === "cd" && segment[1] && segment[1] !== "-") {
      dir = resolve(dir, expandHome(segment[1]));
    } else if (gitAt >= 0) {
      const target = gitPushDir(segment.slice(gitAt + 1), dir);
      if (target && !targets.includes(target)) targets.push(target);
    }
    segment = [];
  };
  for (const word of shellWords(command)) {
    if (SEPARATORS.has(word)) finish();
    else segment.push(word);
  }
  finish();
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
