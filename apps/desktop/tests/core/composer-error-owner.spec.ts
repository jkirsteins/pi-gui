import { expect, test } from "@playwright/test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { desktopIpc } from "../../contracts/ipc";
import { stubNextOpenDialogResult } from "../helpers/native-input";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  reloadDesktopRenderer,
  slowMainIpc,
  waitForMainIpcReplies,
  waitForRendererToApplyReplies,
  makeUserDataDir,
  makeWorkspace,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("a failed send shows its error once, under the composer", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-error-owner");
  const harness = await launchDesktop(userDataDir, { initialWorkspaces: [workspacePath] });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Owner");

    const composer = window.getByTestId("composer");
    const banner = window.getByTestId("composer-error-banner");
    const inline = window.getByTestId("composer-action-errors");
    const nameError = "Add a thread title after /name.";

    await composer.fill("/name");
    await window.getByTestId("send").click();
    await expect(inline).toContainText(nameError);
    await expect(window.getByText(nameError)).toHaveCount(1);
    await expect(banner).toHaveCount(0);

    // An ordinary reply (a canceled Attach files dialog) must keep the flag.
    await slowMainIpc(harness, { channels: [desktopIpc.pickComposerAttachments] });
    await stubNextOpenDialogResult(harness, { canceled: true, filePaths: [] });
    await window.getByRole("button", { name: "Attach files" }).click();
    await waitForMainIpcReplies(harness, desktopIpc.pickComposerAttachments, 1);
    await waitForRendererToApplyReplies(window);
    await expect(inline).toContainText(nameError);
    await expect(window.getByText(nameError)).toHaveCount(1);
    await expect(banner).toHaveCount(0);

    const state = await getDesktopState(window);
    const failed: Extract<SessionDriverEvent, { type: "runFailed" }> = {
      type: "runFailed",
      sessionRef: { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId },
      timestamp: new Date().toISOString(),
      error: { message: "Provider rejected the request" },
    };
    await emitTestSessionEvent(harness, failed);
    await expect(banner).toContainText("Provider rejected the request");

    await composer.fill("/name");
    await window.getByTestId("send").click();
    await expect(inline).toContainText(nameError);
    await composer.fill("/tree extra");
    await window.getByTestId("send").click();
    await expect(banner).toContainText("/tree does not take arguments.");
  } finally {
    await harness.close();
  }
});

test("after a reload the banner shows the error the old page owned", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-error-reload");
  const harness = await launchDesktop(userDataDir, { initialWorkspaces: [workspacePath] });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Owner");
    const banner = window.getByTestId("composer-error-banner");
    const inline = window.getByTestId("composer-action-errors");
    const nameError = "Add a thread title after /name.";

    await window.getByTestId("composer").fill("/name");
    await window.getByTestId("send").click();
    await expect(inline).toContainText(nameError);
    await expect(banner).toHaveCount(0);

    await reloadDesktopRenderer(window);
    await expect(window.locator(".chat-header__title")).toHaveText("Owner");
    await expect(banner).toContainText(nameError);
    await expect(inline).toHaveCount(0);

    const state = await getDesktopState(window);
    const sessionRef = {
      workspaceId: state.selectedWorkspaceId,
      sessionId: state.selectedSessionId,
    };
    const timestamp = new Date().toISOString();
    const updated: Extract<SessionDriverEvent, { type: "sessionUpdated" }> = {
      type: "sessionUpdated",
      sessionRef,
      timestamp,
      snapshot: {
        ref: sessionRef,
        workspace: { workspaceId: workspacePath, path: workspacePath, displayName: "workspace" },
        title: "Owner renamed",
        status: "idle",
        updatedAt: timestamp,
      },
    };
    await emitTestSessionEvent(harness, updated);
    await expect(window.locator(".chat-header__title")).toHaveText("Owner renamed");
    await waitForRendererToApplyReplies(window);
    await expect(banner).toContainText(nameError);
  } finally {
    await harness.close();
  }
});
