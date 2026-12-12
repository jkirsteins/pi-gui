import {
  existsSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, posix, resolve } from "node:path";
import type { Exec, ExecResult } from "./exec.ts";

export const SECTION_START = "<!-- lifecycle:start -->";
export const SECTION_END = "<!-- lifecycle:end -->";

/** The root AGENTS.md section that points every agent to OpenSpec. */
export const LIFECYCLE_SECTION = `${SECTION_START}

## OpenSpec

- Behaviour changes start as an OpenSpec change in \`openspec/changes/\` and are built only after the change is approved. This holds for every agent and tool, inside or outside the task lifecycle.
- The living specs are in \`openspec/specs/\`. Read the spec for an area before changing it, and keep its scenarios and their checks in step with the code.

${SECTION_END}`;

export const INSTALL_HINT =
  "The openspec command is not available. Install it with `npm install -g @fission-ai/openspec`, then run the setup again.";

export const OFF_STATUS = "Lifecycle off: no OpenSpec in this project";
export const NEXT_THREAD_STATUS = "Lifecycle off: it starts with the next thread";
export const SETUP_QUESTION =
  "This project has no OpenSpec, so the task lifecycle is off in this thread: no stages, no edit guard and no always-push. Set up OpenSpec and the lifecycle now? This initialises OpenSpec and adds agent instructions in the primary checkout, and commits only those files.";
export const SETUP_OPTION = "Set up OpenSpec and the lifecycle (recommended)";
export const CONTINUE_OPTION = "Continue without the lifecycle";
export const RETRY_OPTION = "Retry setup";
export const SKIP_HOOKS_OPTION = "Commit without hooks";
export const SETUP_FAILED_STATUS = "Lifecycle setup failed";
export const SETUP_FAILED_BLOCK =
  "The lifecycle setup failed. Do no task work: tell the user what failed and how to recover, then end your turn and wait for the user.";

/** The status line after a failed setup: the first non-empty line of the report. */
export function failedStatus(report: string): string {
  const first = report.split("\n").find((line) => line.trim() !== "") ?? "";
  return `${SETUP_FAILED_STATUS}: ${first.trim()}`;
}

/** The recovery card: its first line is the heading, the rest is its context. */
export function recoveryQuestion(report: string): string {
  return [
    "Lifecycle setup failed. The lifecycle stays off until you choose.",
    "",
    "```",
    report,
    "```",
    "",
    `- "${RETRY_OPTION}" runs the setup again after you fixed the cause.`,
    `- "${SKIP_HOOKS_OPTION}" runs it again with \`git commit --no-verify\`.`,
    `- "${CONTINUE_OPTION}" lets the agent work on your request without the lifecycle.`,
  ].join("\n");
}

/** What the agent is told when the setup failed and the user has not recovered or opted out. */
export function setupFailedSection(report: string): string {
  return [
    "# Lifecycle setup failed",
    "",
    report,
    "",
    "Do not work on the user's request. Tell the user what failed and how to recover: fix the cause and ask for `lifecycle_setup` again, or open the thread in pi-gui and choose on the recovery card. Then end your turn.",
  ].join("\n");
}

const COMMIT_MESSAGE = "chore: set up OpenSpec and agent instructions";
const DECLINE_KEY = "lifecycle.setup";

export interface SetupResult {
  /** False when the setup stopped before it was done. */
  ok: boolean;
  /** Paths the setup commit holds; empty when nothing was committed. */
  committed: string[];
  /** True when a failed commit was undone and the checkout is as before. */
  rolledBack: boolean;
  /** What happened, for the user and the agent. */
  report: string;
}

/** Paths from a git command run with `-z`, which prints them unquoted and NUL-separated. */
const nulList = (stdout: string) => stdout.split("\0").filter(Boolean);

const output = (r: ExecResult) =>
  `${r.stdout}\n${r.stderr}`.trim().split("\n").slice(-8).join("\n");

/** A paragraph is a block between blank lines, compared without surrounding whitespace. */
function paragraphs(text: string): string[] {
  return text
    .split(/\n[ \t]*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

/** Appends the paragraphs of `extra` that `base` lacks, in their order. */
function mergeParagraphs(base: string, extra: string): string {
  const known = new Set(paragraphs(base));
  const missing = paragraphs(extra).filter((block) => !known.has(block));
  if (missing.length === 0) return base;
  return `${base.trimEnd()}\n\n${missing.join("\n\n")}\n`;
}

function withSection(current: string | undefined): string {
  if (current === undefined) return `# Agent instructions\n\n${LIFECYCLE_SECTION}\n`;
  const start = current.indexOf(SECTION_START);
  const end = current.indexOf(SECTION_END, start);
  if (start !== -1 && end !== -1)
    return `${current.slice(0, start)}${LIFECYCLE_SECTION}${current.slice(end + SECTION_END.length)}`;
  return `${current.trimEnd()}\n\n${LIFECYCLE_SECTION}\n`;
}

function readText(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** Replaces `path` itself, never a file a symlink at `path` points to. */
function writeRegular(path: string, content: string): void {
  const temp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, content);
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

/** The root, and every folder with a tracked AGENTS.md or CLAUDE.md, relative to `dir`. */
async function instructionFolders(dir: string, exec: Exec): Promise<string[]> {
  const listed = await exec("git", ["ls-files", "-z"], { cwd: dir });
  const folders = new Set<string>([""]);
  for (const path of nulList(listed.stdout)) {
    const name = basename(path);
    if (name === "AGENTS.md" || name === "CLAUDE.md") {
      const folder = posix.dirname(path);
      folders.add(folder === "." ? "" : folder);
    }
  }
  return [...folders].sort();
}

const inFolder = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** An AGENTS.md symlink is only taken over when it points to a regular CLAUDE.md next to it. */
function linksToSiblingClaude(dir: string, folder: string, ignored: Set<string>): boolean {
  const agentsPath = join(dir, folder, "AGENTS.md");
  const claudePath = join(dir, folder, "CLAUDE.md");
  if (resolve(dirname(agentsPath), readlinkSync(agentsPath)) !== claudePath) return false;
  if (ignored.has(inFolder(folder, "CLAUDE.md"))) return false;
  try {
    return lstatSync(claudePath).isFile();
  } catch {
    return false;
  }
}

/**
 * Makes every folder in `folders` hold an AGENTS.md and a CLAUDE.md symlink to it. Ignored files
 * are left alone. Each changed path is pushed into `changed` right after its write succeeds, so
 * a throw in a later folder still leaves the earlier paths there. Returns what is left for the user.
 */
function writeInstructions(
  dir: string,
  folders: string[],
  ignored: Set<string>,
  changed: string[],
): string[] {
  const notes: string[] = [];
  for (const folder of folders) {
    const rel = (name: string) => inFolder(folder, name);
    const agentsPath = join(dir, folder, "AGENTS.md");
    const claudePath = join(dir, folder, "CLAUDE.md");
    // The preflight allowed an AGENTS.md symlink only to the CLAUDE.md next to it, whose text
    // becomes AGENTS.md below.
    const agentsIsLink = isLink(agentsPath);
    const agentsBefore = agentsIsLink ? undefined : readText(agentsPath);
    let agents = agentsBefore;
    let linkClaude = false;
    if (ignored.has(rel("CLAUDE.md"))) {
      if (exists(claudePath))
        notes.push(`${rel("CLAUDE.md")} is ignored by git. It was left alone.`);
    } else if (isLink(claudePath)) {
      const target = readlinkSync(claudePath);
      if (resolve(dirname(claudePath), target) !== agentsPath)
        notes.push(`${rel("CLAUDE.md")} links to ${target}, not to AGENTS.md. It was left alone.`);
    } else if (exists(claudePath)) {
      const claude = readFileSync(claudePath, "utf8");
      agents = agents === undefined ? claude : mergeParagraphs(agents, claude);
      linkClaude = true;
    } else {
      linkClaude = true;
    }
    if (folder === "") agents = withSection(agents);
    if (agents !== undefined && (agentsIsLink || agents !== agentsBefore)) {
      writeRegular(agentsPath, agents);
      changed.push(rel("AGENTS.md"));
    }
    if (!linkClaude || agents === undefined) continue;
    const temp = join(dir, folder, `.CLAUDE.md.${process.pid}.tmp`);
    try {
      symlinkSync("AGENTS.md", temp);
      renameSync(temp, claudePath);
      changed.push(rel("CLAUDE.md"));
    } catch (error) {
      rmSync(temp, { force: true });
      notes.push(
        `${rel("CLAUDE.md")} could not be made a symlink to AGENTS.md (${String(error)}). It was left as it was; its text is in AGENTS.md.`,
      );
    }
  }
  return notes;
}

/**
 * Switches the task lifecycle on in the primary checkout `dir`: initialises OpenSpec when it is
 * missing, writes the agent instruction files, and commits only those in one commit. Every step
 * that is already done is skipped. Nothing is pushed.
 */
export async function setUpLifecycle(
  setup: { dir: string; skipHooks?: boolean },
  exec: Exec,
): Promise<SetupResult> {
  const { dir } = setup;
  const run = (cmd: string, args: string[]) => exec(cmd, args, { cwd: dir });
  const stop = (report: string): SetupResult => ({
    ok: false,
    committed: [],
    rolledBack: false,
    report,
  });
  const stopBefore = (why: string, files: string[]) =>
    stop(`The setup stopped before changing anything: ${why}\n${files.join("\n")}`);

  const changed: string[] = [];
  let staged: string[] | undefined;
  let noteText = "";
  /** The files `git add` staged: exactly what the setup may undo. */
  const stagedFiles = async (paths: string[]) => {
    await run("git", ["add", "--", ...paths]);
    const diff = await run("git", ["diff", "--cached", "--name-only", "-z", "--", ...paths]);
    return nulList(diff.stdout);
  };
  const undo = async (files: string[]): Promise<ExecResult | undefined> => {
    if (files.length === 0) return undefined;
    const restored = await run("git", [
      "restore",
      "--source=HEAD",
      "--staged",
      "--worktree",
      "--",
      ...files,
    ]);
    return restored.code === 0 ? undefined : restored;
  };
  const notUndone = (why: ExecResult | string, failedUndo: ExecResult): SetupResult =>
    stop(
      `The setup failed and could not be undone. These files are still written and staged; unstage and remove them, or commit them by hand:\n${(staged ?? []).join("\n")}\n${typeof why === "string" ? why : output(why)}\n${output(failedUndo)}${noteText}`,
    );

  try {
    const dirty = await run("git", [
      "status",
      "--porcelain",
      "-z",
      "--untracked-files=all",
      "--",
      "openspec",
      ":(glob)**/AGENTS.md",
      ":(glob)**/CLAUDE.md",
    ]);
    if (dirty.code !== 0) return stop(`git status failed:\n${output(dirty)}`);
    const pending = nulList(dirty.stdout);
    if (pending.length > 0)
      return stopBefore(
        "these files have uncommitted changes. Commit or discard them, then run the setup again.",
        pending,
      );

    const folders = await instructionFolders(dir, exec);
    const candidates = folders.flatMap((f) => [inFolder(f, "AGENTS.md"), inFolder(f, "CLAUDE.md")]);
    const checked = await exec("git", ["check-ignore", "--stdin", "-z"], {
      cwd: dir,
      input: `${candidates.join("\0")}\0`,
    });
    if (checked.code > 1) return stop(`git check-ignore failed:\n${output(checked)}`);
    const ignored = new Set(nulList(checked.stdout));
    const ignoredAgents = candidates.filter((p) => basename(p) === "AGENTS.md" && ignored.has(p));
    if (ignoredAgents.length > 0)
      return stopBefore(
        "AGENTS.md is ignored by git, so the setup could not commit it. Stop ignoring it, then run the setup again.",
        ignoredAgents,
      );
    const agentsLinks = folders
      .filter((f) => isLink(join(dir, f, "AGENTS.md")))
      .filter((f) => !linksToSiblingClaude(dir, f, ignored))
      .map((f) => `${inFolder(f, "AGENTS.md")} -> ${readlinkSync(join(dir, f, "AGENTS.md"))}`);
    if (agentsLinks.length > 0)
      return stopBefore(
        "these AGENTS.md files are symlinks to another file, which the setup does not change. Make each a regular file, then run the setup again.",
        agentsLinks,
      );

    const hasOpenSpec = existsSync(join(dir, "openspec", "config.yaml"));
    if (!hasOpenSpec) {
      const version = await run("openspec", ["--version"]);
      if (version.code !== 0) return stop(INSTALL_HINT);
      const hadFolder = existsSync(join(dir, "openspec"));
      const init = await run("openspec", ["init", "--tools", "none", "--no-animation", "."]);
      if (init.code !== 0 || !existsSync(join(dir, "openspec", "config.yaml"))) {
        if (!hadFolder) rmSync(join(dir, "openspec"), { recursive: true, force: true });
        else {
          // The preflight found openspec/ clean, so whatever is changed or new there came from init.
          await run("git", ["checkout", "--", "openspec"]);
          await run("git", ["clean", "-fdq", "--", "openspec"]);
        }
        return stop(`openspec init failed:\n${output(init)}`);
      }
      changed.push("openspec");
    }

    const notes = writeInstructions(dir, folders, ignored, changed);
    noteText = notes.length > 0 ? `\nNote:\n${notes.join("\n")}` : "";

    if (changed.length === 0) {
      await clearDecline(dir, exec);
      return {
        ok: true,
        committed: [],
        rolledBack: false,
        report: `Nothing to do: the lifecycle is already set up.${noteText}`,
      };
    }
    staged = await stagedFiles(changed);
    const commit = await run("git", [
      "commit",
      ...(setup.skipHooks ? ["--no-verify"] : []),
      "-m",
      COMMIT_MESSAGE,
      "--",
      ...changed,
    ]);
    if (commit.code !== 0) {
      // Only what the setup staged is undone: the preflight found these paths clean, so HEAD holds
      // their state before the setup.
      const failed = await undo(staged);
      if (failed) return notUndone(commit, failed);
      return {
        ok: false,
        committed: [],
        rolledBack: true,
        report: `The setup commit failed, so the setup was undone and nothing changed.\n${output(commit)}${noteText}`,
      };
    }
    const files = await run("git", ["show", "-z", "--name-only", "--format=", "HEAD"]);
    const committed = nulList(files.stdout);
    await clearDecline(dir, exec);
    return {
      ok: true,
      committed,
      rolledBack: false,
      report: `Committed "${COMMIT_MESSAGE}" in ${dir} with:\n${committed.map((f) => `- ${f}`).join("\n")}${noteText}`,
    };
  } catch (error) {
    if (changed.length === 0)
      return stop(`The setup failed before changing anything: ${String(error)}`);
    staged ??= await stagedFiles(changed);
    const failed = await undo(staged);
    if (failed) return notUndone(String(error), failed);
    return stop(`The setup failed, so the setup was undone and nothing changed:\n${String(error)}`);
  }
}

/** The user declined the setup for this project. Kept in the repository's local git config. */
export async function hasDeclined(dir: string, exec: Exec): Promise<boolean> {
  const value = await exec("git", ["config", "--local", "--get", DECLINE_KEY], { cwd: dir });
  return value.code === 0 && value.stdout.trim() === "declined";
}

export async function rememberDecline(dir: string, exec: Exec): Promise<void> {
  await exec("git", ["config", "--local", DECLINE_KEY, "declined"], { cwd: dir });
}

async function clearDecline(dir: string, exec: Exec): Promise<void> {
  if (await hasDeclined(dir, exec))
    await exec("git", ["config", "--local", "--unset", DECLINE_KEY], { cwd: dir });
}
