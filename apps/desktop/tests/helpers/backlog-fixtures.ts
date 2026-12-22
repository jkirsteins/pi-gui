import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import type { Page } from "@playwright/test";
import {
  commitAllInGitRepo,
  initGitRepo,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "./electron-app";

/** JSON captured from the real Backlog.md 1.57.4 CLI by `fixtures/backlog-viewer/capture.mjs`. */
const FIXTURE_ROOT = join(__dirname, "..", "fixtures", "backlog-viewer");

export type BacklogFixtureSet = "alpha" | "beta" | "alpha-worktree";

/**
 * A stand-in for the `backlog` CLI. It answers `task list --json`, `task view <ID> --json`
 * and `config get statuses` from `<cwd>/backlog/fixture/`, appends every call's folder and
 * arguments to $PI_FAKE_BACKLOG_LOG, and exits 1 with $PI_FAKE_BACKLOG_FAIL on stderr when set.
 * While $PI_FAKE_BACKLOG_HOLD lists the folder, `task list --json` logs a `held` entry and waits.
 */
const FAKE_BACKLOG = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
if (process.env.PI_FAKE_BACKLOG_LOG) {
  appendFileSync(process.env.PI_FAKE_BACKLOG_LOG, JSON.stringify({ cwd: process.cwd(), args }) + "\\n");
}
if (process.env.PI_FAKE_BACKLOG_FAIL) {
  process.stderr.write(process.env.PI_FAKE_BACKLOG_FAIL + "\\n");
  process.exit(1);
}
const dir = join(process.cwd(), "backlog", "fixture");
const send = (name) => process.stdout.write(readFileSync(join(dir, name), "utf8"));
const key = args.join(" ");
const holdPath = process.env.PI_FAKE_BACKLOG_HOLD;
if (holdPath && key === "task list --json") {
  const held = () => {
    let text;
    try {
      text = readFileSync(holdPath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
    return text.split("\\n").includes(process.cwd());
  };
  const pause = new Int32Array(new SharedArrayBuffer(4));
  if (held() && process.env.PI_FAKE_BACKLOG_LOG) {
    appendFileSync(process.env.PI_FAKE_BACKLOG_LOG, JSON.stringify({ cwd: process.cwd(), args, held: true }) + "\\n");
  }
  while (held()) Atomics.wait(pause, 0, 0, 50);
}
try {
  if (key === "task list --json") send("list.json");
  else if (key === "config get statuses") send("statuses.txt");
  else if (args[0] === "task" && args[1] === "view" && args[3] === "--json") {
    try {
      send("task-" + args[2].toLowerCase() + ".json");
    } catch {
      process.stderr.write("Task " + args[2].toUpperCase() + " not found.\\n");
      process.exit(1);
    }
  } else {
    process.stderr.write("fake backlog: unsupported arguments: " + key + "\\n");
    process.exit(2);
  }
} catch (error) {
  process.stderr.write(String(error) + "\\n");
  process.exit(1);
}
`;

export async function writeBacklogFixture(repoPath: string, set: BacklogFixtureSet): Promise<void> {
  const target = join(repoPath, "backlog");
  await mkdir(join(target, "fixture"), { recursive: true });
  await cp(join(FIXTURE_ROOT, set), join(target, "fixture"), { recursive: true });
  await cp(join(FIXTURE_ROOT, set, "config.yml"), join(target, "config.yml"));
}

async function makeGitRepo(name: string, set?: BacklogFixtureSet): Promise<string> {
  const repoPath = await makeWorkspace(name);
  if (set) await writeBacklogFixture(repoPath, set);
  await initGitRepo(repoPath);
  await commitAllInGitRepo(repoPath, "init");
  return repoPath;
}

export interface BacklogFixture {
  readonly userDataDir: string;
  readonly agentDir: string;
  readonly fakeBinDir: string;
  readonly emptyBinDir: string;
  readonly logPath: string;
  /** While this file lists a repository path, the fake CLI holds `task list --json` there. */
  readonly holdPath: string;
  readonly alpha: string;
  readonly beta: string;
  readonly gamma: string;
}

export interface BacklogFixtureOptions {
  /** Thread titles seeded into each repository before the app starts. */
  readonly alphaThreads?: readonly string[];
  readonly betaThreads?: readonly string[];
  readonly repositories?: readonly ("alpha" | "beta" | "gamma")[];
}

/** Repositories "alpha" and "beta" with backlogs, "gamma" without, and the fake CLI. */
export async function createBacklogFixture(
  options: BacklogFixtureOptions = {},
): Promise<BacklogFixture> {
  const userDataDir = await makeUserDataDir("pi-backlog-viewer-");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const alpha = await makeGitRepo("alpha", "alpha");
  const beta = await makeGitRepo("beta", "beta");
  const gamma = await makeGitRepo("gamma");
  const scratch = await realpath(await mkdtemp(join(tmpdir(), "pi-fake-backlog-")));
  const fakeBinDir = join(scratch, "bin");
  const emptyBinDir = join(scratch, "empty");
  await mkdir(fakeBinDir, { recursive: true });
  await mkdir(emptyBinDir, { recursive: true });
  await writeFile(join(fakeBinDir, "backlog"), FAKE_BACKLOG, { mode: 0o755 });
  for (const title of options.alphaThreads ?? []) {
    await seedNamedTextSessionFixture(agentDir, alpha, {
      title,
      userText: `Synthetic ${title}`,
      assistantText: "Reply",
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  for (const title of options.betaThreads ?? []) {
    await seedNamedTextSessionFixture(agentDir, beta, {
      title,
      userText: `Synthetic ${title}`,
      assistantText: "Reply",
    });
  }
  return {
    userDataDir,
    agentDir,
    fakeBinDir,
    emptyBinDir,
    logPath: join(scratch, "calls.log"),
    holdPath: join(scratch, "hold"),
    alpha,
    beta,
    gamma,
  };
}

const execFileAsync = promisify(execFile);

/** The real Backlog.md binary the app bundles, for this machine's platform and CPU. */
export function bundledBacklogBinary(): string {
  const os = process.platform === "win32" ? "windows" : process.platform;
  return join(
    __dirname,
    "..",
    "..",
    "bundled-tools",
    "node_modules",
    `backlog.md-${os}-${process.arch}`,
    process.platform === "win32" ? "backlog.exe" : "backlog",
  );
}

/** Makes a backlog in `repoPath` with the real Backlog.md and one task titled `title`. */
export async function makeRealBacklog(repoPath: string, title: string): Promise<void> {
  const backlog = (...args: string[]) =>
    execFileAsync(bundledBacklogBinary(), args, { cwd: repoPath });
  await backlog("init", "Bundled", "--defaults", "--integration-mode", "none");
  await backlog("config", "set", "autoCommit", "false");
  await backlog("config", "set", "remoteOperations", "false");
  await backlog("task", "create", title);
}

export interface LaunchBacklogOptions {
  /** Run the app with its bundled openspec and backlog, as a release does. */
  readonly bundledTools?: boolean;
  readonly repositories?: readonly string[];
  /** Run with no `backlog` executable on PATH. */
  readonly withoutCli?: boolean;
  /** Make the fake CLI exit 1 with this stderr text. */
  readonly failWith?: string;
  /** Where the app logs each desktop notification it sends. */
  readonly notificationLogPath?: string;
}

export async function launchBacklogFixture(
  fixture: BacklogFixture,
  options: LaunchBacklogOptions = {},
): Promise<{ harness: DesktopHarness; window: Page }> {
  const repositories = options.repositories ?? [fixture.alpha, fixture.beta, fixture.gamma];
  const harness = await launchDesktop(fixture.userDataDir, {
    agentDir: fixture.agentDir,
    initialWorkspaces: repositories,
    testMode: "background",
    scrubProviderEnv: true,
    ...(options.notificationLogPath ? { notificationLogPath: options.notificationLogPath } : {}),
    envOverrides: {
      PATH: options.withoutCli
        ? [fixture.emptyBinDir, "/usr/bin", "/bin"].join(delimiter)
        : [fixture.fakeBinDir, process.env.PATH ?? ""].join(delimiter),
      PI_APP_TEST_EXACT_PATH: "1",
      ...(options.bundledTools ? { PI_APP_TEST_BUNDLED_TOOLS: "1" } : {}),
      PI_FAKE_BACKLOG_LOG: fixture.logPath,
      PI_FAKE_BACKLOG_HOLD: fixture.holdPath,
      PI_FAKE_BACKLOG_FAIL: options.failWith,
    },
  });
  const window = await harness.firstWindow();
  for (const repository of repositories) {
    await waitForWorkspaceByPath(window, repository);
  }
  return { harness, window };
}

export async function readFakeBacklogCalls(
  fixture: BacklogFixture,
): Promise<{ cwd: string; args: string[] }[]> {
  const text = await readFile(fixture.logPath, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { cwd: string; args: string[] });
}

/** Adds a task to a repository's fixture backlog the way a new `backlog task create` would show up. */
export async function addFixtureTask(
  repoPath: string,
  id: string,
  title: string,
  patch: Record<string, unknown> = {},
): Promise<void> {
  const dir = join(repoPath, "backlog", "fixture");
  const list = JSON.parse(await readFile(join(dir, "list.json"), "utf8")) as {
    tasks: Record<string, unknown>[];
  };
  const template = list.tasks[0];
  if (!template) throw new Error("fixture has no task to copy");
  const now = new Date().toISOString();
  const summary = {
    ...template,
    id,
    title,
    status: "To Do",
    createdAt: now,
    updatedAt: now,
    ...patch,
  };
  list.tasks.push(summary);
  await writeFile(
    join(dir, `task-${id.toLowerCase()}.json`),
    JSON.stringify({
      schemaVersion: 1,
      kind: "task-view",
      task: { ...summary, description: "Added while the view was open.", comments: [] },
    }),
  );
  await writeFile(join(dir, "list.json"), JSON.stringify(list));
}

/** Makes the fake CLI hold `task list --json` in exactly these repositories; an empty list releases all. */
export async function holdBacklogReads(
  fixture: BacklogFixture,
  repositories: readonly string[],
): Promise<void> {
  if (repositories.length === 0) {
    await rm(fixture.holdPath, { force: true });
    return;
  }
  // Rename so a polling fake CLI never reads a half-written file.
  const next = `${fixture.holdPath}.next`;
  await writeFile(next, repositories.join("\n"));
  await rename(next, fixture.holdPath);
}
