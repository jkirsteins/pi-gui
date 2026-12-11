import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import { createBacklogFixture, launchBacklogFixture } from "../helpers/backlog-fixtures";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCallArgs,
  readMainIpcCalls,
  releaseMainIpc,
  selectSession,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const VIEW_CHANNEL = desktopIpc.setActiveView;
const proofDir = process.env.PI_APP_VIEW_SWITCH_PROOF_DIR;

async function captureProof(window: Page, filename: string): Promise<void> {
  if (!proofDir) return;
  await mkdir(proofDir, { recursive: true });
  await window.screenshot({ path: join(proofDir, filename) });
}

async function expectMainView(window: Page, view: string): Promise<void> {
  await expect.poll(async () => (await getDesktopState(window)).activeView).toBe(view);
}

test("views open at once and stay while main is held", async () => {
  test.setTimeout(120_000);
  const fixture = await createBacklogFixture({ alphaThreads: ["Open thread", "Other thread"] });
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.alpha],
  });
  try {
    await selectSession(window, "Open thread");
    await expect(window.locator(".sidebar__nav")).toHaveAttribute("data-backlog-state", "ready");
    await slowMainIpc(harness, { channels: [VIEW_CHANNEL], hold: true });

    await window.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    await window.getByRole("button", { name: "Skills and extensions", exact: true }).click();
    await expect(window.getByTestId("skills-surface")).toBeVisible();
    await window.getByRole("tab", { name: /Extensions/ }).click();
    await expect(window.getByTestId("extensions-surface")).toBeVisible();
    await window.getByRole("button", { name: "Back to app" }).click();
    await expect(window.getByTestId("composer")).toBeVisible();
    await window.getByTestId("sidebar-scheduled").click();
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();
    await captureProof(window, "scheduled-while-main-held.png");

    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.path === fixture.alpha)!;
    const other = workspace.sessions.find((entry) => entry.title === "Other thread")!;
    const sessionRef = { workspaceId: workspace.id, sessionId: other.id };
    const timestamp = new Date().toISOString();
    await emitTestSessionEvent(harness, {
      type: "sessionUpdated",
      sessionRef,
      timestamp,
      snapshot: {
        ref: sessionRef,
        workspace: { workspaceId: workspace.id, path: workspace.path, displayName: workspace.name },
        title: "Renamed while switching",
        status: "idle",
        updatedAt: timestamp,
      },
    });
    await expect(window.locator(".sidebar")).toContainText("Renamed while switching");
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();

    await window.getByTestId("sidebar-backlog").click();
    await expect(window.getByTestId("backlog-view")).toBeVisible();
    await window.locator(".sidebar__new").click();
    await expect(window.getByTestId("new-thread-logo")).toBeVisible();

    expect((await getDesktopState(window)).activeView).toBe("threads");
    await releaseMainIpc(harness, VIEW_CHANNEL);
    await expectMainView(window, "new-thread");
    await expect(window.getByTestId("new-thread-logo")).toBeVisible();
    expect(await readMainIpcCalls(harness, VIEW_CHANNEL)).toBe(7);
    expect((await readMainIpcCallArgs(harness, VIEW_CHANNEL)).map((args) => args[0])).toEqual([
      "settings",
      "skills",
      "extensions",
      "threads",
      "scheduled",
      "backlog",
      "new-thread",
    ]);
  } finally {
    await harness.close();
  }
});

test("a failed view switch goes back and shows the error", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("view-failure");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Failure thread");
    await slowMainIpc(harness, {
      channels: [VIEW_CHANNEL],
      hold: true,
      failWith: "forced view failure",
    });

    await window.getByTestId("sidebar-scheduled").click();
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();
    await waitForMainIpcCalls(harness, VIEW_CHANNEL, 1);
    await expect(window.getByRole("alert")).toHaveCount(0);
    await releaseMainIpc(harness, VIEW_CHANNEL);

    await expect(window.getByTestId("scheduled-tasks-view")).toHaveCount(0);
    await expect(window.getByTestId("composer")).toBeVisible();
    expect((await getDesktopState(window)).activeView).toBe("threads");
    const alert = window.getByRole("alert");
    await expect(alert).toContainText("forced view failure");
    await captureProof(window, "view-switch-failure-alert.png");
    await expect(alert).not.toContainText("Error invoking remote method");
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(window.getByRole("alert")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("the last view survives a restart", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("view-restart");
  const first = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Restart thread");
    await slowMainIpc(first, { channels: [VIEW_CHANNEL], hold: true });
    await window.getByTestId("sidebar-scheduled").click();
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();
    await waitForMainIpcCalls(first, VIEW_CHANNEL, 1);
    await releaseMainIpc(first, VIEW_CHANNEL);
    await expectMainView(window, "scheduled");
  } finally {
    await first.close();
  }

  const second = await launchDesktop(userDataDir, { testMode: "background" });
  try {
    const window = await second.firstWindow();
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible({ timeout: 15_000 });
    await expectMainView(window, "scheduled");
  } finally {
    await second.close();
  }
});
