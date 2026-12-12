import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { desktopIpc } from "../../contracts/ipc";
import {
  getDesktopState,
  launchDesktop,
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

test("a held fork shows progress at once and a failure keeps the dialog open with its error", async () => {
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
  } finally {
    await harness.close();
  }
});
