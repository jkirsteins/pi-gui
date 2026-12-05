import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Exec, ExecResult } from "./exec.ts";

const CONFIG_FILES = ["backlog/config.yml", "backlog.config.yml", ".backlog/config.yml"];

/** Whether Backlog.md is initialised in this folder. */
export function hasBacklog(dir: string): boolean {
  return CONFIG_FILES.some((file) => existsSync(join(dir, file)));
}

export interface BacklogSetup {
  /** The repository's primary checkout, or the folder itself when it is not a git repository. */
  dir: string;
  /** Project name shown in the backlog. */
  name: string;
  git: boolean;
}

const output = (r: ExecResult) =>
  `${r.stdout}\n${r.stderr}`.trim().split("\n").slice(-8).join("\n");

/**
 * Creates a Backlog.md backlog the way every project here uses it: changes commit themselves,
 * and nothing is pushed or fetched behind the user's back. `ok` is false only when the backlog
 * itself could not be created; later problems are listed in `failures` without undoing it.
 */
export async function setUpBacklog(
  setup: BacklogSetup,
  exec: Exec,
): Promise<{ ok: boolean; failures: string[] }> {
  const run = (cmd: string, args: string[]) => exec(cmd, args, { cwd: setup.dir });
  const init = await run("backlog", [
    "init",
    setup.name,
    "--defaults",
    "--integration-mode",
    "none",
    ...(setup.git ? [] : ["--no-git"]),
  ]);
  if (init.code !== 0) return { ok: false, failures: [`backlog init failed:\n${output(init)}`] };

  const failures: string[] = [];
  const settings: [string, string][] = setup.git
    ? [
        ["autoCommit", "true"],
        ["remoteOperations", "false"],
      ]
    : [["remoteOperations", "false"]];
  for (const [key, value] of settings) {
    const set = await run("backlog", ["config", "set", key, value]);
    if (set.code !== 0) failures.push(`backlog config set ${key} ${value} failed:\n${output(set)}`);
  }
  if (setup.git) {
    // Only the backlog folder is committed, so anything else the user has in progress is untouched.
    await run("git", ["add", "--", "backlog"]);
    const commit = await run("git", ["commit", "-m", "chore: set up Backlog.md", "--", "backlog"]);
    if (commit.code !== 0) {
      failures.push(
        `The new backlog folder could not be committed; commit it by hand:\n${output(commit)}`,
      );
    }
  }
  return { ok: true, failures };
}
