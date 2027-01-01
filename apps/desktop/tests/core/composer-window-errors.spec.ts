import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import {
  COMPOSER_IMAGE_MAX_BYTES,
  composerImageBytesLimitMessage,
} from "../../contracts/composer-attachments";
import { desktopIpc } from "../../contracts/ipc";
import {
  clickSession,
  createNamedThread,
  dropFilesOnComposer,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  releaseMainIpc,
  slowMainIpc,
  waitForMainIpcCalls,
  writeTinyPng,
} from "../helpers/electron-app";

async function dropHugeImage(window: Page): Promise<void> {
  await window.evaluate(
    ({ surfaceTestId, byteLength }) => {
      const surface = document.querySelector<HTMLElement>(`[data-testid='${surfaceTestId}']`);
      if (!surface) {
        throw new Error(`Composer surface was unavailable for test id: ${surfaceTestId}`);
      }
      const file = new File([new Uint8Array(byteLength)], "huge.png", { type: "image/png" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const event = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { configurable: true, value: transfer });
      surface.dispatchEvent(event);
    },
    { surfaceTestId: "composer-surface", byteLength: COMPOSER_IMAGE_MAX_BYTES + 1 },
  );
}

async function launchTwoThreads(name: string) {
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Other");
  const otherState = await getDesktopState(window);
  const otherRef = {
    workspaceId: otherState.selectedWorkspaceId,
    sessionId: otherState.selectedSessionId,
  };
  await createNamedThread(window, "Main");
  return { harness, window, workspacePath, otherRef };
}

test("a window error stays through state pushes and typing until an attachment is accepted", async () => {
  test.setTimeout(120_000);
  const { harness, window, workspacePath, otherRef } = await launchTwoThreads(
    "composer-window-error-stays",
  );
  try {
    const banner = window.getByTestId("composer-error-banner");
    const state = await getDesktopState(window);
    const failed: Extract<SessionDriverEvent, { type: "runFailed" }> = {
      type: "runFailed",
      sessionRef: { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId },
      timestamp: new Date().toISOString(),
      error: { message: "Provider rejected the request" },
    };
    await emitTestSessionEvent(harness, failed);
    await expect(banner).toHaveText("Provider rejected the request");

    await dropHugeImage(window);
    await expect(banner).toHaveText(composerImageBytesLimitMessage());
    expect((await getDesktopState(window)).lastError).toBe("Provider rejected the request");

    const timestamp = new Date().toISOString();
    const renamed: Extract<SessionDriverEvent, { type: "sessionUpdated" }> = {
      type: "sessionUpdated",
      sessionRef: otherRef,
      timestamp,
      snapshot: {
        ref: otherRef,
        workspace: { workspaceId: otherRef.workspaceId, path: workspacePath },
        title: "Other renamed",
        status: "idle",
        updatedAt: timestamp,
      },
    };
    await emitTestSessionEvent(harness, renamed);
    await expect(window.locator(".sidebar").getByText("Other renamed")).toBeVisible();
    await expect(banner).toHaveText(composerImageBytesLimitMessage());

    await window.getByTestId("composer").fill("still typing");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("still typing");
    await expect(banner).toHaveText(composerImageBytesLimitMessage());

    const tinyPath = join(workspacePath, "tiny.png");
    await writeTinyPng(tinyPath);
    await dropFilesOnComposer(window, [tinyPath], "composer-surface");
    await expect(window.locator(".composer-attachment--image")).toHaveCount(1);
    await expect(banner).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("sending or selecting another thread clears a window error, and it does not follow the user", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchTwoThreads("composer-window-error-clears");
  try {
    const banner = window.getByTestId("composer-error-banner");
    await dropHugeImage(window);
    await expect(banner).toHaveText(composerImageBytesLimitMessage());

    await slowMainIpc(harness, {
      channels: [desktopIpc.submitComposer],
      hold: true,
      failWith: "forced send failure",
    });
    // A shell command gets no message row, so its error stays at the composer.
    await window.getByTestId("composer").fill("!ls");
    await window.getByTestId("send").click();
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await expect(banner).toHaveCount(0);

    await releaseMainIpc(harness, desktopIpc.submitComposer);
    await expect(window.getByTestId("composer-action-errors")).toContainText("forced send failure");
    await expect(banner).toHaveCount(0);

    await dropHugeImage(window);
    await expect(banner).toHaveText(composerImageBytesLimitMessage());
    await clickSession(window, "Other");
    await expect(window.locator(".chat-header__title")).toHaveText("Other");
    await expect(banner).toHaveCount(0);
    await expect(window.getByTestId("composer-action-errors")).toHaveCount(0);

    await clickSession(window, "Main");
    await expect(window.locator(".chat-header__title")).toHaveText("Main");
    await expect(banner).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
