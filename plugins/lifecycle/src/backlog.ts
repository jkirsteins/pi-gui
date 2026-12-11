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

export type TaskEnding = "merged" | "completed" | "closed";

/** The part of pi's ExtensionToolContext that the update uses. */
export interface ToolCaller {
  readonly tools: readonly { name: string }[];
  executeTool(
    name: string,
    args: unknown,
    options?: { signal?: AbortSignal },
  ): Promise<{ isError: boolean; result: { content: { type: string; text?: string }[] } }>;
}

export interface BacklogFinish {
  /** The primary checkout. */
  backlogDir: string;
  /** The task worktree, where gh finds the pull request. */
  worktree: string;
  id: string;
  ending: TaskEnding;
  reason?: string;
  taskName: string;
}

type ToolOutcome = Awaited<ReturnType<ToolCaller["executeTool"]>>;

const VIEW_TOOL = "mcp__backlog__task_view";
const EDIT_TOOL = "mcp__backlog__task_edit";

const outcomeText = (o: ToolOutcome) =>
  o.result.content
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
const lastLine = (o: ToolOutcome) =>
  outcomeText(o)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .at(-1) ?? "";

const hasLine = (text: string, line: string) => text.split("\n").some((l) => l.trim() === line);

async function summaryFor(finish: BacklogFinish, exec: Exec): Promise<string> {
  if (finish.ending === "completed") return `Completed without a merge: ${finish.reason}`;
  const fallback = "Merged in this task's pull request.";
  try {
    const pr = await exec("gh", ["pr", "view", "--json", "number,url"], { cwd: finish.worktree });
    if (pr.code !== 0) return fallback;
    const json = JSON.parse(pr.stdout) as { number?: unknown; url?: unknown };
    if (typeof json.number === "number" && typeof json.url === "string")
      return `Merged in pull request #${json.number}: ${json.url}`;
  } catch {
    // fall through to the generic summary
  }
  return fallback;
}

/**
 * Closes the backlog task a finished lifecycle task was linked to, through the backlog MCP tools.
 * Returns one report line and never throws: the stage change must not depend on it.
 */
export async function finishBacklogTask(
  finish: BacklogFinish,
  caller: ToolCaller,
  exec: Exec,
  signal?: AbortSignal,
): Promise<string> {
  const { id } = finish;
  const skipped = (why: string) => `Backlog task ${id}: skipped, ${why}`;
  try {
    const names = new Set(caller.tools.map((t) => t.name));
    if (!names.has(VIEW_TOOL) || !names.has(EDIT_TOOL))
      return hasBacklog(finish.backlogDir)
        ? skipped("the backlog tools are not connected in this thread.")
        : skipped("this project has no backlog.");

    const view = await caller.executeTool(VIEW_TOOL, { id }, { signal });
    if (view.isError) return skipped(`it could not be read: ${lastLine(view)}`);
    const viewText = outcomeText(view);
    const status = /^Status:[^\p{L}\n]*(.+?)\s*$/mu.exec(viewText)?.[1];
    if (!status) return skipped("its status could not be read.");
    if (status === "Done") return `Backlog task ${id}: already Done, left unchanged.`;

    let edit: ToolOutcome;
    let done: string;
    if (finish.ending === "closed") {
      const note = `Lifecycle task "${finish.taskName}" was dropped: ${finish.reason}`
        .replace(/\s+/g, " ")
        .trim();
      if (hasLine(viewText, note))
        return `Backlog task ${id}: left open, the drop note is already there, left unchanged.`;
      edit = await caller.executeTool(EDIT_TOOL, { id, notesAppend: [note] }, { signal });
      done = `Backlog task ${id}: left open, note added.`;
    } else {
      const finalSummary = await summaryFor(finish, exec);
      edit = await caller.executeTool(EDIT_TOOL, { id, status: "Done", finalSummary }, { signal });
      done = `Backlog task ${id}: set to Done with a final summary.`;
    }
    return edit.isError ? skipped(`task_edit failed: ${lastLine(edit)}`) : done;
  } catch (error) {
    return skipped(`${error instanceof Error ? error.message : String(error)}`);
  }
}
