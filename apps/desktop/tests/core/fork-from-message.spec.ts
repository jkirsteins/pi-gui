import { execFile } from "node:child_process";
import { chmod, stat, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { promisify } from "node:util";
import { desktopIpc } from "../../contracts/ipc";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import { timeUntil } from "../helpers/shown-timing";
import {
  chooseThreadGrouping,
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcReplies,
  releaseMainIpc,
  seedAgentDir,
  seedForkSessionFixture,
  selectSession,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForTimelineLayout,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("forks a thread from an assistant response into a new sidebar session", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("fork-from-message-workspace");
  await seedAgentDir(agentDir);
  await seedForkSessionFixture(agentDir, workspacePath);

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Fork fixture session");

    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("Third fork question");

    const workspace = await waitForWorkspaceByPath(window, workspacePath);
    const before = await getDesktopState(window);
    const beforeWorkspace = before.workspaces.find((entry) => entry.id === workspace.id);
    const beforeSessionCount = beforeWorkspace?.sessions.length ?? 0;
    const beforeSelectedSessionId = before.selectedSessionId;

    // Fork after the second assistant response (codex-style); history up to and including it branches off.
    const secondAnswer = transcript.locator(".timeline-item--assistant", {
      hasText: "Second fork answer",
    });
    await secondAnswer.hover();
    await secondAnswer.getByTestId("fork-from-message").click();

    const forkModal = window.getByTestId("fork-modal");
    await expect(forkModal).toBeVisible();
    await expect(window.getByTestId("fork-modal-preview")).toContainText("Second fork answer");
    await expect(window.getByTestId("fork-environment-local")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await window.getByTestId("fork-modal-confirm").click();
    await expect(forkModal).toHaveCount(0);

    // A new session is created and selected.
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const ws = state.workspaces.find((entry) => entry.id === workspace.id);
        return ws?.sessions.length ?? 0;
      })
      .toBe(beforeSessionCount + 1);

    const after = await getDesktopState(window);
    expect(after.selectedSessionId).not.toBe(beforeSelectedSessionId);
    expect(after.selectedWorkspaceId).toBe(workspace.id);

    // The composer starts empty so the forked thread continues from the existing history (codex-style).
    await expect(window.getByTestId("composer")).toHaveValue("");

    // The branched transcript keeps the full history up to and including the forked response.
    await expect(transcript).toContainText("First fork answer");
    await expect(transcript).toContainText("Second fork question");
    await expect(transcript).toContainText("Second fork answer");
    // Everything after the fork point is dropped.
    await expect(transcript).not.toContainText("Third fork question");
  } finally {
    await harness.close();
  }
});

test("a fork that main refuses before it starts keeps the dialog open with its error", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("fork-held-workspace");
  await seedAgentDir(agentDir);
  await seedForkSessionFixture(agentDir, workspacePath);

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await selectSession(window, "Fork fixture session");
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("Third fork question");
    await waitForTimelineLayout(window);

    const secondAnswer = transcript.locator(".timeline-item--assistant", {
      hasText: "Second fork answer",
    });
    await secondAnswer.hover();
    await secondAnswer.getByTestId("fork-from-message").click();
    const forkModal = window.getByTestId("fork-modal");
    await expect(forkModal).toBeVisible();

    await slowMainIpc(harness, {
      channels: [desktopIpc.forkThread],
      hold: true,
      failWith: "forced fork failure",
    });
    const rows = window.locator(".session-row");
    const rowsBefore = await rows.count();
    const confirm = window.getByTestId("fork-modal-confirm");
    await confirm.click();

    await waitForMainIpcCalls(harness, desktopIpc.forkThread, 1);
    await expect(confirm).toBeDisabled();
    await expect(confirm).toContainText("Forking");
    expect(await readMainIpcReplies(harness, desktopIpc.forkThread)).toBe(0);

    await releaseMainIpc(harness, desktopIpc.forkThread);
    await expect(forkModal).toBeVisible();
    const error = window.getByTestId("fork-modal-error");
    await expect(error).toContainText("forced fork failure");
    await expect(error).not.toContainText("Error invoking remote method");
    await expect(confirm).toBeEnabled();
    await expect(rows).toHaveCount(rowsBefore);
    await expect(window.getByTestId("thread-start-row")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

const execFileAsync = promisify(execFile);
const git = async (cwd: string, ...args: string[]) =>
  (await execFileAsync("git", args, { cwd })).stdout.trim();

/** A git project with a thread named "Fork source" that has one exchange per question. */
async function launchForkProject(name: string, questions: readonly string[]) {
  const userDataDir = await makeUserDataDir();
  const project = await makeGitWorkspace(name);
  // The bundled lifecycle plugin asks to set up OpenSpec on a thread's first input; decline it.
  await git(project, "config", "--local", "lifecycle.setup", "declined");
  const server = await startScriptedOpenAiServer((request) => {
    const asked = JSON.stringify(
      request.messages.filter((message) => message.role === "user").at(-1),
    );
    return {
      text:
        questions.find((question) => asked.includes(question))?.replace("question", "answer") ??
        "ok",
    };
  });
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [project],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  const root = await waitForWorkspaceByPath(window, project);
  await chooseThreadGrouping(window, "workspace");
  await createNamedThread(window, "Fork source");
  const composer = window.getByTestId("composer");
  for (const question of questions) {
    await composer.fill(question);
    await composer.press("Enter");
    await expect(window.getByTestId("transcript")).toContainText(
      question.replace("question", "answer"),
      { timeout: 60_000 },
    );
    await expect.poll(async () => (await selectedThread(window))?.status).toBe("idle");
  }
  const state = await getDesktopState(window);
  const source = {
    workspaceId: state.selectedWorkspaceId,
    sessionId: state.selectedSessionId,
  };
  const close = async () => {
    await harness.close();
    await server.close();
  };
  return { project, server, harness, window, root, source, close };
}

async function selectedThread(window: Page) {
  const state = await getDesktopState(window);
  return state.workspaces
    .find((workspace) => workspace.id === state.selectedWorkspaceId)
    ?.sessions.find((session) => session.id === state.selectedSessionId);
}

async function openWorktreeFork(window: Page, reply: string) {
  const answer = window
    .getByTestId("transcript")
    .locator(".timeline-item--assistant", { hasText: reply });
  await answer.hover();
  await answer.getByTestId("fork-from-message").click();
  await window.getByTestId("fork-environment-worktree").click();
  return window.getByTestId("fork-modal-confirm");
}

async function slowWorktreeAdd(project: string) {
  const hook = join(project, ".git", "hooks", "post-checkout");
  await writeFile(hook, "#!/bin/sh\nsleep 2\n");
  await chmod(hook, 0o755);
}

async function startingThreads(window: Page) {
  return (await getDesktopState(window)).threadStarts;
}

const selectedKey = async (window: Page) => {
  const state = await getDesktopState(window);
  return `${state.selectedWorkspaceId}:${state.selectedSessionId}`;
};

test("a fork into a slowed worktree opens at once, then shows its history", async () => {
  test.setTimeout(150_000);
  const rig = await launchForkProject("fork-slow-worktree", ["alpha question", "beta question"]);
  const { window, server, root, source } = rig;
  try {
    await slowWorktreeAdd(rig.project);
    const requests = server.requests.length;
    const transcript = window.getByTestId("transcript");
    const startRow = window.locator(
      `.workspace-group[data-workspace-id="${root.id}"] [data-testid="thread-start-row"]`,
    );

    const confirm = await openWorktreeFork(window, "alpha answer");
    const shown = await timeUntil(window, [
      { selector: '[data-testid="fork-modal"]', count: 0 },
      {
        selector: '[data-testid="thread-start-row"].session-row--active',
        text: "Fork source",
        count: 1,
      },
    ]);
    await confirm.click();
    expect(await shown()).toBeLessThan(150);
    await expect(startRow).toContainText("Fork source");
    const surface = window.getByTestId("thread-start");
    await expect(
      surface.locator('[data-testid="thread-start-step"][data-step="worktree"]'),
    ).toHaveAttribute("data-state", "running");
    await expect(surface).toContainText("Creating worktree");
    await expect(surface.locator(".thread-start__prompt")).toHaveCount(0);
    await expect(surface.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
    const firstId = (await startingThreads(window))[0]!.id;

    await expect(window.getByTestId("composer")).toBeFocused({ timeout: 30_000 });
    await expect(window.getByTestId("composer")).toHaveValue("");
    await expect(transcript).toContainText("alpha answer");
    await expect(transcript).not.toContainText("beta question");
    await expect(window.getByTestId("thread-start-row")).toHaveCount(0);
    expect(await selectedKey(window)).toBe(firstId);
    expect((await selectedThread(window))?.title).toBe("Fork source");
    const state = await getDesktopState(window);
    const worktree = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
    expect(worktree.kind).toBe("worktree");
    expect(worktree.rootWorkspaceId).toBe(root.id);
    expect(server.requests.length).toBe(requests);

    const openSource = async () => {
      await window.evaluate((ref) => globalThis.window.piApp!.selectSession(ref), source);
      await expect(transcript).toContainText("beta answer");
    };
    await openSource();
    await (await openWorktreeFork(window, "alpha answer")).click();
    await expect(window.getByTestId("thread-start")).toBeVisible();
    const secondId = (await startingThreads(window))[0]!.id;
    await openSource();
    await expect
      .poll(async () => (await startingThreads(window)).length, { timeout: 30_000 })
      .toBe(0);
    await window.waitForTimeout(500);
    expect(await selectedKey(window)).toBe(`${source.workspaceId}:${source.sessionId}`);
    await expect(transcript).toContainText("alpha answer");
    await expect(transcript).toContainText("beta answer");
    const second = (await getDesktopState(window)).workspaces
      .filter((workspace) => workspace.rootWorkspaceId === root.id)
      .flatMap((workspace) =>
        workspace.sessions.map((session) => ({
          workspaceId: workspace.id,
          sessionId: session.id,
        })),
      )
      .find((ref) => `${ref.workspaceId}:${ref.sessionId}` === secondId);
    expect(second).toBeDefined();
    await window.evaluate((ref) => globalThis.window.piApp!.selectSession(ref), second!);
    await expect(transcript).toContainText("alpha answer");
    await expect(transcript).not.toContainText("beta question");
  } finally {
    await rig.close();
  }
});

test("a fork whose setup fails shows the error in the starting thread and leaves no worktree", async () => {
  test.setTimeout(120_000);
  const rig = await launchForkProject("fork-failed-setup", ["alpha question"]);
  const { window, harness, project, source } = rig;
  try {
    await harness.electronApp.evaluate(() => {
      const hooks = (
        globalThis as unknown as {
          __PI_APP_TEST_HOOKS: { failNextFork: (message: string) => void };
        }
      ).__PI_APP_TEST_HOOKS;
      hooks.failNextFork("forced session failure");
    });
    await (await openWorktreeFork(window, "alpha answer")).click();
    await expect(window.getByTestId("fork-modal")).toHaveCount(0);
    const surface = window.getByTestId("thread-start");
    await expect(
      surface.locator('[data-testid="thread-start-step"][data-step="session"]'),
    ).toHaveAttribute("data-state", "failed");
    await expect(surface.getByRole("alert")).toContainText("forced session failure");
    const folder = (await startingThreads(window))[0]!.workspaceId;
    expect((await git(project, "worktree", "list")).split("\n")).toHaveLength(1);
    expect(await git(project, "branch", "--list", "pi/*")).toBe("");
    await expect(stat(folder)).rejects.toThrow();

    await surface.getByRole("button", { name: "Dismiss" }).click();
    await expect(window.getByTestId("thread-start-row")).toHaveCount(0);
    await window.evaluate((ref) => globalThis.window.piApp!.selectSession(ref), source);
    await expect(window.getByTestId("transcript")).toContainText("alpha answer");
  } finally {
    await rig.close();
  }
});
