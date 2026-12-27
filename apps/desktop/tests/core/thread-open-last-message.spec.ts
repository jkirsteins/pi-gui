import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  selectSession,
  streamAssistantDeltas,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const TEST_TIMEOUT_MS = 240_000;

async function expectLastReplyInView(window: Page): Promise<void> {
  const pane = window.getByTestId("timeline-pane");
  await expect(pane).toHaveAttribute("data-layout", "settled");
  await expect
    .poll(async () => {
      const paneBox = await pane.boundingBox();
      const rowBox = await window
        .getByTestId("transcript")
        .getByText("tall reply 30")
        .first()
        .boundingBox();
      if (!paneBox || !rowBox) return false;
      return (
        rowBox.y >= paneBox.y - 1 && rowBox.y + rowBox.height <= paneBox.y + paneBox.height + 1
      );
    })
    .toBe(true);
}

test("the last message stays in view after open, a full resend, a hide and show, and a reload", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const workspacePath = await makeWorkspace("last-message");
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Tall");
    for (let n = 1; n <= 30; n += 1) {
      await streamAssistantDeltas(harness, window, [`tall reply ${n}`], `tall-run-${n}`);
    }
    await createNamedThread(window, "Other");
    await selectSession(window, "Tall");
    await expect(window.getByTestId("transcript")).toContainText("tall reply 30");
    await expectLastReplyInView(window);

    await window.evaluate(() => globalThis.window.piApp?.resendSelectedTranscript());
    await expectLastReplyInView(window);

    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      const target = BrowserWindow.getAllWindows()[0]!;
      target.hide();
      target.show();
    });
    await expectLastReplyInView(window);

    await window.reload();
    await waitForWorkspaceByPath(window, workspacePath);
    await expect(window.getByTestId("transcript")).toContainText("tall reply 30");
    await expectLastReplyInView(window);
  } finally {
    await harness.close();
  }
});
