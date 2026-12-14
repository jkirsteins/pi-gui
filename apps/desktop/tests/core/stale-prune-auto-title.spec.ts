import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type ElectronApplication } from "@playwright/test";
import { sessionKey } from "@pi-gui/session-driver";
import {
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  resolveDeferredThreadTitle,
  seedAgentDir,
  seedForkSessionFixture,
  selectSession,
  setDeferredThreadTitleMode,
  waitForDeferredThreadTitleRequest,
  waitForSessionByTitle,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

type TestHooks = {
  startupRefreshHeld: () => boolean;
  releaseStartupRefresh: () => void;
  pendingAutoTitleCount: () => number;
  extensionFlagSessionCount: () => number;
};

function hooks(electronApp: ElectronApplication) {
  return <K extends keyof TestHooks>(name: K) =>
    electronApp.evaluate(
      (_, hookName) =>
        (globalThis as unknown as { __PI_APP_TEST_HOOKS: Record<string, () => unknown> })
          .__PI_APP_TEST_HOOKS[hookName as string]!(),
      name,
    ) as Promise<ReturnType<TestHooks[K]>>;
}

test("a thread started during the held startup refresh gets its generated title", async () => {
  test.setTimeout(90_000);
  const harness = await launchDesktop(await makeUserDataDir("pi-app-user-data-"), {
    initialWorkspaces: [await makeWorkspace("stale-prune-auto-title")],
    testMode: "background",
    envOverrides: { PI_APP_TEST_HOLD_STARTUP_REFRESH: "1" },
  });
  const hook = hooks(harness.electronApp);
  try {
    const window = await harness.firstWindow();
    await expect.poll(() => hook("startupRefreshHeld")).toBe(true);
    await setDeferredThreadTitleMode(harness);
    await openNewThread(window);
    const composer = window.getByTestId("new-thread-composer");
    await composer.fill("Fix the stale prune title race");
    await expect(window.getByRole("button", { name: "Start thread" })).toBeEnabled();
    await composer.press("Enter");
    await expect.poll(() => hook("pendingAutoTitleCount")).toBe(1);
    await hook("releaseStartupRefresh");
    await waitForDeferredThreadTitleRequest(harness);
    await resolveDeferredThreadTitle(harness, "Stale prune title");
    await expect(window.locator(".chat-header__title")).toHaveText("Stale prune title");
    await expect(
      window.locator(".session-row__select", { hasText: "Stale prune title" }),
    ).toBeVisible();
    await expect(window.locator(".session-row__select", { hasText: "New thread" })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

const planFlagExtension = String.raw`
export default function planFlagExtension(pi) {
  pi.registerFlag("plan", { type: "boolean", default: false, description: "Plan without editing files" });
}
`;

test("a fork made during the held startup refresh keeps its extension flags", async () => {
  test.setTimeout(150_000);
  const userDataDir = await makeUserDataDir("pi-app-user-data-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("stale-prune-fork-flags");
  await seedAgentDir(agentDir);
  await writeProjectExtension(workspacePath, "plan-flag.ts", planFlagExtension);
  const fixture = await seedForkSessionFixture(agentDir, workspacePath);

  const firstRun = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  let sourceKey: string;
  try {
    const window = await firstRun.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);
    const source = await waitForSessionByTitle(window, workspace.id, fixture.title);
    sourceKey = sessionKey({ workspaceId: workspace.id, sessionId: source.id });
  } finally {
    await firstRun.close();
  }
  const uiStatePath = join(userDataDir, "ui-state.json");
  const saved = JSON.parse(await readFile(uiStatePath, "utf8")) as Record<string, unknown>;
  saved.extensionFlagsBySession = { [sourceKey]: { plan: true } };
  await writeFile(uiStatePath, `${JSON.stringify(saved, null, 2)}\n`);

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    envOverrides: { PI_APP_TEST_HOLD_STARTUP_REFRESH: "1" },
  });
  const hook = hooks(harness.electronApp);
  try {
    const window = await harness.firstWindow();
    await expect.poll(() => hook("startupRefreshHeld")).toBe(true);
    await selectSession(window, fixture.title);
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("Third fork question");
    await transcript
      .locator(".timeline-item--assistant", { hasText: "Second fork answer" })
      .getByTestId("fork-from-message")
      .click();
    await window.getByTestId("fork-modal-confirm").click();
    await expect.poll(() => hook("extensionFlagSessionCount")).toBe(2);
    await hook("releaseStartupRefresh");
    await expect(window.getByTestId("fork-modal")).toHaveCount(0);
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .not.toBe(sourceKey.split("::").at(-1));
    const state = await getDesktopState(window);
    const forkKey = sessionKey({
      workspaceId: state.selectedWorkspaceId,
      sessionId: state.selectedSessionId,
    });
    expect(state.extensionFlagsBySession[forkKey]).toEqual({ plan: true });
    await expect(window.getByTestId("extension-flags-session-badge")).toBeVisible();
  } finally {
    await harness.close();
  }
});
