import { expect, test } from "@playwright/test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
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
