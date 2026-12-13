import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  resolveDeferredThreadTitle,
  setDeferredThreadTitleMode,
  startThreadViaIpc,
  waitForDeferredThreadTitleRequest,
} from "../helpers/electron-app";

type TestHooks = {
  startupRefreshHeld: () => boolean;
  releaseStartupRefresh: () => void;
  pendingAutoTitleCount: () => number;
};

test("a thread started during the held startup refresh gets its generated title", async () => {
  test.setTimeout(90_000);
  const harness = await launchDesktop(await makeUserDataDir("pi-app-user-data-"), {
    initialWorkspaces: [await makeWorkspace("stale-prune-auto-title")],
    testMode: "background",
    envOverrides: { PI_APP_TEST_HOLD_STARTUP_REFRESH: "1" },
  });
  const hook = <K extends keyof TestHooks>(name: K) =>
    harness.electronApp.evaluate(
      (_, hookName) =>
        (globalThis as unknown as { __PI_APP_TEST_HOOKS: Record<string, () => unknown> })
          .__PI_APP_TEST_HOOKS[hookName as string]!(),
      name,
    ) as Promise<ReturnType<TestHooks[K]>>;
  try {
    const window = await harness.firstWindow();
    await expect.poll(() => hook("startupRefreshHeld")).toBe(true);
    await setDeferredThreadTitleMode(harness);
    const started = startThreadViaIpc(window, { prompt: "Fix the stale prune title race" });
    await expect.poll(() => hook("pendingAutoTitleCount")).toBe(1);
    await hook("releaseStartupRefresh");
    await started;
    await waitForDeferredThreadTitleRequest(harness);
    await resolveDeferredThreadTitle(harness, "Stale prune title");
    await expect(window.locator(".chat-header__title")).toHaveText("Stale prune title");
    await expect(window.locator(".session-row__select", { hasText: "New thread" })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
