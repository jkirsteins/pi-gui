import { execFile } from "node:child_process";
import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "../../contracts/desktop-state";
import {
  addWorkspaceViaIpc,
  chooseThreadGrouping,
  commitAllInGitRepo,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  runOrchestrationRuntimeTool,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

const execFileAsync = promisify(execFile);
const git = async (cwd: string, ...args: string[]) =>
  (await execFileAsync("git", args, { cwd })).stdout.trim();

interface TrackedRecord {
  path: string;
  branchName: string;
  projectPath: string;
  owner: { workspaceId: string; sessionId: string };
  createdAt: string;
  retiredAt?: string;
  removedAt?: string;
}

async function pathExists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

async function branchExists(repo: string, branch: string): Promise<boolean> {
  return git(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(
    () => true,
    () => false,
  );
}

async function findFile(dir: string, includes: string): Promise<string | undefined> {
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = await findFile(full, includes);
      if (found) return found;
    } else if (entry.name.includes(includes)) {
      return full;
    }
  }
  return undefined;
}

const CLOSING = "pi-gui is archiving this task";

/** The model's requests that came after the closing message reached the thread. */
function closingRequests(requests: readonly ScriptedChatRequest[]) {
  return requests.filter((request) =>
    request.messages.some((message) => message.content.includes(CLOSING)),
  );
}

async function setup(
  options: {
    remote?: boolean;
    reply?: (request: ScriptedChatRequest) => ScriptedReply;
    env?: Readonly<Record<string, string>>;
  } = {},
) {
  const userDataDir = await makeUserDataDir();
  const project = await makeGitWorkspace("cleanup-project");
  await writeFile(join(project, ".gitignore"), "target/\n");
  await commitAllInGitRepo(project, "ignore target");
  // The bundled lifecycle plugin asks to set up OpenSpec on a thread's first input; decline it.
  await git(project, "config", "--local", "lifecycle.setup", "declined");
  let remote: string | undefined;
  if (options.remote) {
    remote = `${project}-remote.git`;
    await execFileAsync("git", ["init", "--bare", remote]);
    await git(project, "remote", "add", "origin", remote);
  }
  const server = await startScriptedOpenAiServer(options.reply ?? (() => ({ text: "ok" })));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [project],
      scrubProviderEnv: true,
      testMode: "background",
      ...(options.env ? { envOverrides: options.env } : {}),
    });
  let harness = await launch();
  let window = await harness.firstWindow();
  const root = await waitForWorkspaceByPath(window, project);
  const rig = {
    userDataDir,
    agentDir,
    project,
    remote,
    root,
    server,
    get harness() {
      return harness;
    },
    get window() {
      return window;
    },
    async relaunch(whileClosed?: () => Promise<void>) {
      await harness.close();
      await whileClosed?.();
      harness = await launch();
      window = await harness.firstWindow();
    },
    async close() {
      await harness.close();
      await server.close();
    },
  };
  return rig;
}

type Rig = Awaited<ReturnType<typeof setup>>;

async function startThread(
  rig: Rig,
  environment: "worktree" | "local",
  prompt?: string,
  rootWorkspaceId = rig.root.id,
): Promise<{ ref: SessionRef; state: DesktopAppState }> {
  await rig.window.evaluate((input) => globalThis.window.piApp.startThread(input), {
    rootWorkspaceId,
    environment,
    ...(prompt ? { prompt } : {}),
  });
  // Main answers at once with the starting thread; the real thread opens when setup ends.
  await expect
    .poll(async () => (await getDesktopState(rig.window)).activeView, { timeout: 30_000 })
    .toBe("threads");
  const state = await getDesktopState(rig.window);
  return {
    ref: { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId },
    state,
  };
}

function workspaceOf(state: DesktopAppState, ref: SessionRef) {
  const workspace = state.workspaces.find((entry) => entry.id === ref.workspaceId);
  if (!workspace) throw new Error(`No workspace ${ref.workspaceId}`);
  return workspace;
}

function archive(rig: Rig, ref: SessionRef) {
  return rig.window.evaluate((target) => globalThis.window.piApp.archiveSession(target), ref);
}

async function records(rig: Rig): Promise<TrackedRecord[]> {
  const file = JSON.parse(
    await readFile(join(rig.userDataDir, "tracked-worktrees.json"), "utf8"),
  ) as { worktrees: TrackedRecord[] };
  return file.worktrees;
}

async function expectTotals(rig: Rig, created: number, removed: number) {
  const view = rig.window.locator(".settings-view");
  if (!(await view.isVisible())) {
    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
  }
  await rig.window.getByRole("button", { name: "General", exact: true }).click();
  await expect(rig.window.getByTestId("worktrees-created")).toHaveText(String(created));
  await expect(rig.window.getByTestId("worktrees-removed")).toHaveText(String(removed));
}

async function waitForReply(rig: Rig, ref: SessionRef) {
  await expect
    .poll(async () => {
      const state = await getDesktopState(rig.window);
      return workspaceOf(state, ref).sessions.find((entry) => entry.id === ref.sessionId)?.status;
    })
    .toBe("idle");
  await expect
    .poll(
      async () =>
        (await getDesktopState(rig.window)).workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((entry) => entry.id === ref.sessionId)?.preview ?? "",
    )
    .not.toBe("");
}

test("the folder menu offers no Create permanent worktree", async () => {
  test.setTimeout(90_000);
  const rig = await setup();
  try {
    await chooseThreadGrouping(rig.window, "workspace");
    await rig.window
      .getByRole("button", { name: `Workspace actions for ${rig.root.name}` })
      .click();
    await expect(rig.window.locator(".workspace-menu").last()).toBeVisible();
    await expect(rig.window.getByRole("button", { name: "Create permanent worktree" })).toHaveCount(
      0,
    );
    expect(
      await rig.window.evaluate(
        () => (globalThis.window.piApp as unknown as Record<string, unknown>).createWorktree,
      ),
    ).toBeUndefined();
  } finally {
    await rig.close();
  }
});

test("a new worktree thread raises the created total and the totals survive a restart", async () => {
  test.setTimeout(120_000);
  const rig = await setup();
  try {
    const startedAt = Date.now();
    const { ref, state } = await startThread(rig, "worktree");
    const worktree = workspaceOf(state, ref);
    expect(worktree.kind).toBe("worktree");
    await expectTotals(rig, 1, 0);

    const [record, ...rest] = await records(rig);
    expect(rest).toHaveLength(0);
    expect(record!.path).toBe(worktree.path);
    expect(record!.branchName).toBe(worktree.branchName);
    expect(record!.branchName).toMatch(/^pi\//);
    expect(record!.projectPath).toBe(rig.project);
    expect(record!.owner).toEqual({ workspaceId: ref.workspaceId, sessionId: ref.sessionId });
    expect(new Date(record!.createdAt).toISOString()).toBe(record!.createdAt);
    expect(Date.parse(record!.createdAt)).toBeGreaterThanOrEqual(startedAt);

    await rig.relaunch();
    await expectTotals(rig, 1, 0);
  } finally {
    await rig.close();
  }
});

test("a thread forked into a worktree owns its worktree", async () => {
  test.setTimeout(120_000);
  const rig = await setup();
  try {
    const source = await startThread(rig, "local", "Say something");
    await waitForReply(rig, source.ref);
    await rig.window.evaluate((input) => globalThis.window.piApp.forkThread(input), {
      sourceWorkspaceId: source.ref.workspaceId,
      sourceSessionId: source.ref.sessionId,
      rootWorkspaceId: rig.root.id,
      environment: "worktree" as const,
      userMessageIndex: 0,
      position: "after" as const,
    });
    await expect
      .poll(async () => (await getDesktopState(rig.window)).threadStarts.length, {
        timeout: 30_000,
      })
      .toBe(0);
    const forked = await getDesktopState(rig.window);
    const ref = { workspaceId: forked.selectedWorkspaceId, sessionId: forked.selectedSessionId };
    const worktree = workspaceOf(forked, ref);
    expect(worktree.kind).toBe("worktree");
    await expectTotals(rig, 1, 0);
    const branch = worktree.branchName!;
    expect(await pathExists(worktree.path)).toBe(true);

    await archive(rig, ref);
    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    await expect.poll(() => branchExists(rig.project, branch)).toBe(false);
    await expectTotals(rig, 1, 1);
    const after = await getDesktopState(rig.window);
    const sourceSession = workspaceOf(after, source.ref).sessions.find(
      (entry) => entry.id === source.ref.sessionId,
    );
    expect(sourceSession?.archivedAt).toBeUndefined();
  } finally {
    await rig.close();
  }
});

test("a worktree made before tracking is neither removed nor counted", async () => {
  test.setTimeout(120_000);
  const rig = await setup();
  try {
    const outside = `${rig.project}-outside`;
    await git(rig.project, "worktree", "add", "-b", "pi/outside", outside);
    await addWorkspaceViaIpc(rig.window, outside);
    const folder = await waitForWorkspaceByPath(rig.window, await realpath(outside));
    const { ref } = await startThread(rig, "local", undefined, folder.id);
    await archive(rig, ref);
    await expect
      .poll(async () => {
        const state = await getDesktopState(rig.window);
        return workspaceOf(state, ref).sessions.find((entry) => entry.id === ref.sessionId)
          ?.archivedAt;
      })
      .toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(await pathExists(outside)).toBe(true);
    expect(await branchExists(rig.project, "pi/outside")).toBe(true);
    await expectTotals(rig, 0, 0);
  } finally {
    await rig.close();
  }
});

test("archiving the owner removes its folder and local branch even with unsaved work", async () => {
  test.setTimeout(150_000);
  const rig = await setup({ remote: true });
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    const branch = worktree.branchName!;
    await git(worktree.path, "push", "origin", `HEAD:refs/heads/${branch}`);
    await writeFile(join(worktree.path, "unpushed.txt"), "unpushed\n");
    await commitAllInGitRepo(worktree.path, "unpushed commit");
    await writeFile(join(worktree.path, "README.md"), "modified\n");
    await writeFile(join(worktree.path, "untracked.txt"), "untracked\n");
    await mkdir(join(worktree.path, "target"), { recursive: true });
    await writeFile(join(worktree.path, "target", "big.bin"), "ignored\n");
    const sessionFile = await findFile(rig.agentDir, ref.sessionId);
    expect(sessionFile).toBeTruthy();

    await chooseThreadGrouping(rig.window, "workspace");
    await archive(rig, ref);

    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    await expect.poll(() => branchExists(rig.project, branch)).toBe(false);
    expect(await git(rig.remote!, "rev-parse", "--verify", `refs/heads/${branch}`)).toMatch(
      /^[0-9a-f]{40}$/,
    );
    expect(await pathExists(sessionFile!)).toBe(true);
    await expectTotals(rig, 1, 1);
  } finally {
    await rig.close();
  }
});

test("archiving a task gives its thread one turn to clean up while its folders still exist", async () => {
  test.setTimeout(150_000);
  const marker = join(tmpdir(), `closing-marker-${process.pid}-${Date.now()}`);
  const rig = await setup({
    reply: (request) => {
      if (!request.messages.some((message) => message.content.includes(CLOSING)))
        return { text: "ok" };
      if (request.messages.at(-1)?.role === "tool") return { text: "Stopped the dev server." };
      // Fails when the worktree is already gone: the command runs in it.
      return { tool: "bash", args: { command: `ls README.md && pwd -P > "${marker}"` } };
    },
  });
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    const folder = await realpath(worktree.path);
    expect(closingRequests(rig.server.requests)).toHaveLength(0);

    await archive(rig, ref);

    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    expect((await readFile(marker, "utf8")).trim()).toBe(folder);
    const closing = closingRequests(rig.server.requests)[0]!.messages.find((message) =>
      message.content.includes(CLOSING),
    )!.content;
    expect(closing).toContain(`- ${worktree.path}\n`);
    expect(closing).toMatch(/\n- .*\/scratch\/.*\n/);
    // One closing turn: the tool call and the answer after it.
    expect(closingRequests(rig.server.requests)).toHaveLength(2);
  } finally {
    await rig.close();
    await rm(marker, { force: true });
  }
});

test("a closed task leaves a report: a note in its thread and a saved record", async () => {
  test.setTimeout(150_000);
  const rig = await setup({
    reply: (request) =>
      request.messages.some((message) => message.content.includes(CLOSING))
        ? { text: "Stopped the dev server." }
        : { text: "ok" },
  });
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    const sessionFile = await findFile(rig.agentDir, ref.sessionId);

    await archive(rig, ref);

    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    const { reports } = JSON.parse(
      await readFile(join(rig.userDataDir, "task-reports.json"), "utf8"),
    ) as { reports: Record<string, unknown>[] };
    expect(reports).toHaveLength(1);
    const report = reports[0]!;
    expect(report).toMatchObject({
      workspaceId: ref.workspaceId,
      sessionId: ref.sessionId,
      project: rig.project.split("/").at(-1),
      threads: 1,
      cleanup: "Stopped the dev server.",
    });
    // This project does not use the task lifecycle, so the thread has no stages.
    expect(report.stages).toEqual([]);
    expect(Date.parse(String(report.closedAt))).toBeGreaterThan(
      Date.parse(String(report.startedAt)),
    );
    // The folders of a new task keep a running total on this file system.
    if (process.platform === "darwin") expect(report.bytes as number).toBeGreaterThan(0);
    const saved = await readFile(sessionFile!, "utf8");
    expect(saved).toContain("Task closed after");
    expect(saved).toContain("- Disk space freed: ");
    // The note comes after the thread's own cleanup answer.
    expect(saved.indexOf("Task closed after")).toBeGreaterThan(
      saved.indexOf("Stopped the dev server."),
    );
  } finally {
    await rig.close();
  }
});

test("a closing turn that does not end is stopped and the task is archived anyway", async () => {
  test.setTimeout(150_000);
  const rig = await setup({
    env: { PI_APP_TEST_CLOSING_LIMIT_MS: "3000" },
    reply: (request) =>
      request.messages.some((message) => message.content.includes(CLOSING))
        ? { hang: true }
        : { text: "ok" },
  });
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);

    await archive(rig, ref);

    await expect.poll(() => pathExists(worktree.path), { timeout: 30_000 }).toBe(false);
    expect(closingRequests(rig.server.requests)).toHaveLength(1);
  } finally {
    await rig.close();
  }
});

test("a thread in the project's own folder gets no closing turn when it is archived", async () => {
  test.setTimeout(150_000);
  const rig = await setup();
  try {
    const { ref } = await startThread(rig, "local", "Say something");
    await waitForReply(rig, ref);
    const before = rig.server.requests.length;

    await archive(rig, ref);

    await expect
      .poll(
        async () =>
          (await getDesktopState(rig.window)).workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((entry) => entry.id === ref.sessionId)?.archivedAt,
      )
      .toBeTruthy();
    expect(rig.server.requests).toHaveLength(before);
  } finally {
    await rig.close();
  }
});

test("archiving the owner deletes a scratch folder that holds an Electron app", async () => {
  test.setTimeout(150_000);
  const rig = await setup();
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    const data = await realpath(rig.userDataDir);
    const scratch = join(data, "scratch", worktree.path.slice(join(data, "worktrees").length + 1));
    // Electron's own file calls treat an `.asar` file as a folder; a real one is needed to show it.
    const electron = createRequire(__filename)("electron") as unknown as string;
    const resources =
      process.platform === "darwin"
        ? join(dirname(electron), "..", "Resources")
        : join(dirname(electron), "resources");
    const app = join(scratch, "clone", "node_modules", "electron", "dist");
    await mkdir(app, { recursive: true });
    await copyFile(join(resources, "default_app.asar"), join(app, "default_app.asar"));
    await writeFile(join(scratch, "notes.txt"), "spike\n");

    await archive(rig, ref);

    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    await expect.poll(() => pathExists(scratch), { timeout: 15_000 }).toBe(false);
  } finally {
    await rig.close();
  }
});

test("a worktree folder removed outside the app moves under its project without a restart", async () => {
  test.setTimeout(150_000);
  const rig = await setup();
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    expect(worktree.kind).toBe("worktree");

    await git(rig.project, "worktree", "remove", "--force", worktree.path);
    expect(await pathExists(worktree.path)).toBe(false);
    // Choosing the project again makes the app read git's worktree list.
    await addWorkspaceViaIpc(rig.window, rig.project);

    await expect
      .poll(async () => {
        const entry = workspaceOf(await getDesktopState(rig.window), ref);
        return [entry.kind, entry.rootWorkspaceId, entry.worktreeRemoved];
      })
      .toEqual(["worktree", rig.root.id, true]);
    const primaries = (await getDesktopState(rig.window)).workspaces.filter(
      (entry) => entry.kind === "primary",
    );
    expect(primaries.map((entry) => entry.path)).toEqual([rig.project]);
    await chooseThreadGrouping(rig.window, "workspace");
    await expect(
      rig.window.locator(`.workspace-group[data-workspace-id="${rig.root.id}"]`),
    ).toHaveCount(1);
    await expect(
      rig.window.locator(`.workspace-group[data-workspace-id="${worktree.id}"]`),
    ).toHaveCount(0);
    const saved = JSON.parse(await readFile(join(rig.userDataDir, "catalogs.json"), "utf8")) as {
      workspaces: { path: string; removedWorktreeOf?: string }[];
    };
    expect(saved.workspaces.find((entry) => entry.path === worktree.path)?.removedWorktreeOf).toBe(
      rig.project,
    );
  } finally {
    await rig.close();
  }
});

test("a new task shows its disk space in Settings and, once heavy, on its row", async () => {
  test.skip(process.platform !== "darwin", "folder totals are kept by APFS");
  test.setTimeout(180_000);
  const rig = await setup();
  const tick = () =>
    rig.harness.electronApp.evaluate(async () => {
      const hooks = (
        globalThis as { __PI_APP_TEST_HOOKS?: { tickTaskProgress?: () => Promise<void> } }
      ).__PI_APP_TEST_HOOKS;
      await hooks!.tickTaskProgress!();
    });
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    const data = await realpath(rig.userDataDir);
    const scratch = join(data, "scratch", worktree.path.slice(join(data, "worktrees").length + 1));
    // Both folders were marked while empty, and the record says so.
    expect((await records(rig))[0]).toMatchObject({ path: worktree.path, totalsKept: true });
    expect(await pathExists(scratch)).toBe(true);

    await writeFile(join(worktree.path, "build.bin"), Buffer.alloc(30 * 1024 * 1024, 1));
    await writeFile(join(scratch, "spike.bin"), Buffer.alloc(10 * 1024 * 1024, 2));
    await tick();
    const title = workspaceOf(await getDesktopState(rig.window), ref).sessions.find(
      (entry) => entry.id === ref.sessionId,
    )!.title;
    const row = rig.window.locator(".session-row").filter({ hasText: title });
    await expect(row.getByTestId("task-progress")).toHaveCount(0);
    await rig.window.getByRole("button", { name: "Settings", exact: true }).click();
    await rig.window.getByRole("button", { name: "General", exact: true }).click();
    const sizeRow = rig.window.locator(".settings-row").filter({ hasText: title });
    await expect(sizeRow.getByTestId("task-storage-size")).toHaveText("42 MB");
    await expect(sizeRow).toContainText("cleanup-project");
    await expect(rig.window.getByTestId("task-storage-total")).toHaveText("42 MB");
    await expect(rig.window.getByTestId("task-storage-not-measured")).toHaveCount(0);

    // Clones share their disk blocks but count in full: 80 of a 64 MB file read as over 5 GB.
    const seed = join(scratch, "seed.bin");
    await writeFile(seed, Buffer.alloc(64 * 1024 * 1024, 3));
    await mkdir(join(scratch, "clones"));
    for (let index = 0; index < 80; index += 1)
      await execFileAsync("cp", ["-c", seed, join(scratch, "clones", `${index}.bin`)]);
    await tick();
    await expect(sizeRow.getByTestId("task-storage-size")).toHaveText("5.5 GB");
    await expect(rig.window.getByTestId("task-storage-total")).toHaveText("5.5 GB");
    await rig.window.keyboard.press("Escape");
    await chooseThreadGrouping(rig.window, "workspace");
    const progress = rig.window
      .locator(".session-row")
      .filter({ hasText: title })
      .getByTestId("task-progress");
    await expect(progress.locator(".session-row__task-progress-text")).toHaveText("5.5 GB");
    await expect(progress).toHaveAttribute("title", "Disk 5.5 GB");

    await archive(rig, ref);
    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    await expect.poll(() => pathExists(scratch), { timeout: 15_000 }).toBe(false);
  } finally {
    await rig.close();
  }
});

test("a removal that fails does not raise the removed total", async () => {
  test.setTimeout(150_000);
  const rig = await setup();
  let locked: string | undefined;
  try {
    const first = await startThread(rig, "worktree");
    const second = await startThread(rig, "worktree");
    const firstWorktree = workspaceOf(first.state, first.ref);
    const secondWorktree = workspaceOf(second.state, second.ref);
    expect(firstWorktree.path).not.toBe(secondWorktree.path);
    locked = join(firstWorktree.path, "locked");
    await mkdir(locked);
    await writeFile(join(locked, "file.txt"), "held\n");
    await chmod(locked, 0o555);

    await archive(rig, first.ref);
    await archive(rig, second.ref);

    await expect.poll(() => pathExists(secondWorktree.path)).toBe(false);
    await expectTotals(rig, 2, 1);
    expect(await pathExists(firstWorktree.path)).toBe(true);
  } finally {
    if (locked) await chmod(locked, 0o755).catch(() => undefined);
    await rig.close();
  }
});

test("archiving a worker alone keeps the worktree", async () => {
  test.setTimeout(150_000);
  const rig = await setup();
  try {
    const { ref, state } = await startThread(rig, "worktree", "Say something");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "create_child_thread",
      sessionRef: ref,
      params: { prompt: "Say hello." },
    });
    let child: SessionRef | undefined;
    await expect
      .poll(async () => {
        const link = (await getDesktopState(rig.window)).childThreadLinks.find(
          (entry) => entry.parentSessionId === ref.sessionId,
        );
        child = link
          ? { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId }
          : undefined;
        return link?.status;
      })
      .toBeTruthy();
    await archive(rig, child!);
    await expect
      .poll(async () => {
        const after = await getDesktopState(rig.window);
        return workspaceOf(after, child!).sessions.find((entry) => entry.id === child!.sessionId)
          ?.archivedAt;
      })
      .toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(await pathExists(worktree.path)).toBe(true);
    expect(await branchExists(rig.project, worktree.branchName!)).toBe(true);
    await expectTotals(rig, 1, 0);
  } finally {
    await rig.close();
  }
});

test("a thread whose worktree was removed opens read-only without Restore, also after a restart", async () => {
  test.setTimeout(180_000);
  const rig = await setup();
  try {
    const { ref, state } = await startThread(rig, "worktree", "First message of the thread");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    const title = workspaceOf(await getDesktopState(rig.window), ref).sessions.find(
      (entry) => entry.id === ref.sessionId,
    )!.title;
    await archive(rig, ref);
    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    await expectTotals(rig, 1, 1);

    const check = async () => {
      const back = rig.window.getByRole("button", { name: "Back to app" });
      if (await back.isVisible()) await back.click();
      const toggle = rig.window.locator(".archived-thread-group__toggle");
      await expect(toggle).toBeVisible();
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      const row = rig.window
        .locator(".session-list--archived .session-row")
        .filter({ hasText: title })
        .first();
      await expect(row).toBeVisible();
      await expect(row.getByLabel(/^Restore /)).toHaveCount(0);
      await row.locator(".session-row__select").click();
      await expect(rig.window.getByText("First message of the thread").first()).toBeVisible();
      await expect(rig.window.getByTestId("composer-read-only")).toBeVisible();
      await expect(rig.window.getByTestId("composer")).toHaveCount(0);
      await row.click({ button: "right" });
      await expect(row.getByRole("menu")).toBeVisible();
      await expect(
        row.getByRole("menu").getByRole("button", { name: "Restore thread" }),
      ).toHaveCount(0);
      await rig.window.keyboard.press("Escape");
      const now = await getDesktopState(rig.window);
      expect(now.lastError ?? "").toBe("");
      expect(now.startupDiagnostics ?? []).not.toContainEqual(
        expect.objectContaining({ workspacePath: worktree.path }),
      );
    };
    await check();
    await rig.relaunch();
    await check();
  } finally {
    await rig.close();
  }
});

test("main refuses to restore a thread of a removed worktree", async () => {
  test.setTimeout(120_000);
  const rig = await setup();
  try {
    const { ref, state } = await startThread(rig, "worktree");
    const worktree = workspaceOf(state, ref);
    await archive(rig, ref);
    await expect.poll(() => pathExists(worktree.path)).toBe(false);
    const after = await rig.window.evaluate(
      (target) => globalThis.window.piApp.unarchiveSession(target),
      ref,
    );
    expect(after.lastError ?? "").toContain("cannot be restored");
    const session = workspaceOf(await getDesktopState(rig.window), ref).sessions.find(
      (entry) => entry.id === ref.sessionId,
    );
    expect(session?.archivedAt).toBeTruthy();
  } finally {
    await rig.close();
  }
});

test("an archived owner's removed worktree stays under its project without the tracking file", async () => {
  test.setTimeout(180_000);
  const rig = await setup();
  let twin: string | undefined;
  try {
    const { ref, state } = await startThread(rig, "worktree", "First message of the thread");
    await waitForReply(rig, ref);
    const worktree = workspaceOf(state, ref);
    await archive(rig, ref);
    await expect.poll(() => pathExists(worktree.path)).toBe(false);

    // Same folder name, so the same slug: the startup pass for old leftovers cannot pick a project.
    twin = await makeGitWorkspace("cleanup-project");
    await addWorkspaceViaIpc(rig.window, twin);
    await waitForWorkspaceByPath(rig.window, twin);

    await rig.relaunch(async () => {
      await rm(join(rig.userDataDir, "tracked-worktrees.json"), { force: true });
      await rm(join(rig.userDataDir, "tracked-worktrees.json.bak"), { force: true });
    });

    await expect
      .poll(async () => {
        const kept = (await getDesktopState(rig.window)).workspaces.find(
          (workspace) => workspace.path === worktree.path,
        );
        return {
          kind: kept?.kind,
          root: kept?.rootWorkspaceId,
          removed: kept?.worktreeRemoved,
          thread: kept?.sessions.some((session) => session.id === ref.sessionId),
        };
      })
      .toEqual({ kind: "worktree", root: rig.root.id, removed: true, thread: true });
    await expect(
      rig.window.locator(`.workspace-group[data-workspace-id="${worktree.id}"]`),
    ).toHaveCount(0);
    const toggle = rig.window.locator(".archived-thread-group__toggle");
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(rig.window.locator(".session-list--archived .session-row").first()).toBeVisible();
  } finally {
    await rig.close();
    if (twin) await rm(dirname(twin), { recursive: true, force: true });
  }
});

test("saved entries of worktrees removed before this change move under their project", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeGitWorkspace("leftover-project");
  const otherFolder = await makeGitWorkspace("user-added-folder");
  const root = join(await realpath(userDataDir), "worktrees");
  const entryPaths = {
    a: join(root, "leftover-project", "wt-a-1111"),
    b: join(root, "leftover-project", "wt-b-2222"),
    c: join(root, "no-such-repo", "wt-c-3333"),
  };
  const now = new Date().toISOString();
  const workspaceEntry = (path: string, displayName: string, sortOrder: number) => ({
    workspaceId: path,
    path,
    displayName,
    lastOpenedAt: now,
    sortOrder,
    pinned: false,
  });
  const sessionEntry = (workspaceId: string, sessionId: string, title: string) => ({
    sessionRef: { workspaceId, sessionId },
    workspaceId,
    title,
    updatedAt: now,
    archivedAt: now,
    status: "idle",
  });
  const sessions = [
    sessionEntry(entryPaths.a, "session-a", "Leftover thread A"),
    sessionEntry(entryPaths.b, "session-b", "Leftover thread B"),
    sessionEntry(entryPaths.c, "session-c", "Unmatched thread C"),
  ];
  await writeFile(
    join(userDataDir, "catalogs.json"),
    `${JSON.stringify({
      version: 2,
      workspaces: [
        workspaceEntry(project, "leftover-project", 0),
        workspaceEntry(entryPaths.a, "Worktree A", 1),
        workspaceEntry(entryPaths.b, "Worktree B", 2),
        workspaceEntry(entryPaths.c, "Worktree C", 3),
        workspaceEntry(otherFolder, "user-added-folder", 4),
      ],
      sessions,
      worktrees: [],
      sessionFiles: {},
      stoppedReplies: {},
      openQuestions: {},
    })}\n`,
  );
  const otherThread = sessionEntry(otherFolder, "session-d", "User folder thread D");
  const saved = JSON.parse(await readFile(join(userDataDir, "catalogs.json"), "utf8")) as {
    sessions: unknown[];
  };
  saved.sessions.push(otherThread);
  await writeFile(join(userDataDir, "catalogs.json"), `${JSON.stringify(saved)}\n`);

  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [project],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    const root0 = await waitForWorkspaceByPath(window, project);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return [entryPaths.a, entryPaths.b].map((path) => {
          const entry = state.workspaces.find((workspace) => workspace.path === path);
          return {
            kind: entry?.kind,
            root: entry?.rootWorkspaceId,
            removed: entry?.worktreeRemoved,
            sessions: entry?.sessions.length,
          };
        });
      })
      .toEqual(
        [entryPaths.a, entryPaths.b].map(() => ({
          kind: "worktree",
          root: root0.id,
          removed: true,
          sessions: 1,
        })),
      );
    const state = await getDesktopState(window);
    for (const path of [entryPaths.c, otherFolder]) {
      const entry = state.workspaces.find((workspace) => workspace.path === path);
      expect(entry?.kind).toBe("primary");
      expect(entry?.worktreeRemoved).toBeUndefined();
      expect(entry?.sessions).toHaveLength(1);
    }
    for (const path of [entryPaths.a, entryPaths.b]) {
      const entry = state.workspaces.find((workspace) => workspace.path === path)!;
      await expect(window.locator(`.workspace-group[data-workspace-id="${entry.id}"]`)).toHaveCount(
        0,
      );
    }
    const toggle = window.locator(".archived-thread-group__toggle").first();
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    for (const title of ["Leftover thread A", "Leftover thread B"]) {
      await expect(
        window.locator(".session-list--archived .session-row").filter({ hasText: title }),
      ).toHaveCount(1);
    }
  } finally {
    await harness.close();
  }
  const after = JSON.parse(await readFile(join(userDataDir, "catalogs.json"), "utf8")) as {
    workspaces: Array<{ path: string; removedWorktreeOf?: string }>;
    sessions: Array<{ archivedAt?: string }>;
  };
  expect(after.workspaces).toHaveLength(5);
  expect(after.sessions.filter((session) => session.archivedAt)).toHaveLength(4);
  const tied = after.workspaces.filter((entry) => entry.removedWorktreeOf).map((e) => e.path);
  expect(tied.sort()).toEqual([entryPaths.a, entryPaths.b].sort());
});
