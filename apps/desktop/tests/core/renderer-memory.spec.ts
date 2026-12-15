import { expect, test } from "@playwright/test";
import {
  clickSession,
  createSessionViaIpc,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForRendererToApplyReplies,
} from "../helpers/electron-app";
import { countLiveObjectsWithProperty } from "../helpers/renderer-heap";

test("thirty thread switches keep no more app states alive than five", async () => {
  test.setTimeout(300_000);
  const workspacePath = await makeWorkspace("renderer-memory");
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    // Six threads would put one under "Show more".
    for (let n = 1; n <= 5; n += 1) {
      await createSessionViaIpc(window, workspacePath, `Thread ${n}`);
    }
    const counts: Record<number, number> = {};
    for (let i = 1; i <= 30; i += 1) {
      const title = `Thread ${(i % 5) + 1}`;
      await clickSession(window, title);
      await expect(window.locator(".chat-header__title")).toHaveText(title);
      if (i === 5 || i === 30) {
        await waitForRendererToApplyReplies(window);
        counts[i] = await countLiveObjectsWithProperty(window, "runtimeByWorkspace");
      }
    }
    expect(counts[30]).toBeLessThanOrEqual(counts[5]! + 2);
  } finally {
    await harness.close();
  }
});
