import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  createSessionViaIpc,
  emitTestSessionEvent,
  emitTestSessionEvents,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  clearStatePushLog,
  dropNextStatePush,
  installStatePushLog,
  readStatePushLog,
  threadContext,
  threadUpdate,
  waitForQuietStatePushes,
} from "../helpers/state-push-log";

const platformModifier = process.platform === "darwin" ? "meta" : "control";

async function launchWithWorkspace(name: string) {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  const state = await getDesktopState(window);
  const workspaceId = state.selectedWorkspaceId || state.workspaces[0]!.id;
  return { harness, window, workspaceId };
}

function sidebarRow(window: Page, title: string) {
  return window.locator(".session-row", { hasText: title });
}

test("a burst of thread events reaches a window as batched pushes", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWithWorkspace("delta-burst");
  try {
    await createNamedThread(window, "Thread B");
    await createNamedThread(window, "Thread A");
    await expect(window.locator(".chat-header__title")).toHaveText("Thread A");
    const threadB = await threadContext(window, "Thread B");
    await waitForQuietStatePushes(harness).catch(() => undefined);
    await installStatePushLog(harness);

    await emitTestSessionEvents(
      harness,
      Array.from({ length: 60 }, (_, index) =>
        threadUpdate(threadB, { title: `Burst ${index + 1}`, status: "idle" }),
      ),
    );

    await expect(sidebarRow(window, "Burst 60")).toBeVisible();
    const log = await readStatePushLog(harness);
    expect(log.length).toBeGreaterThan(0);
    expect(log.length).toBeLessThan(60);
    for (let index = 1; index < log.length; index += 1) {
      expect(log[index]!.at - log[index - 1]!.at).toBeGreaterThanOrEqual(48);
    }
  } finally {
    await harness.close();
  }
});

test("while a thread streams each push is a small part of the state", async () => {
  test.setTimeout(120_000);
  const { harness, window, workspaceId } = await launchWithWorkspace("delta-small");
  try {
    for (let index = 1; index <= 20; index += 1) {
      await createSessionViaIpc(window, workspaceId, `Thread ${index}`);
    }
    await expect(window.locator(".chat-header__title")).toHaveText("Thread 20");
    const thread1 = await threadContext(window, "Thread 1");
    await waitForQuietStatePushes(harness).catch(() => undefined);
    await installStatePushLog(harness);

    for (let index = 1; index <= 40; index += 1) {
      await emitTestSessionEvents(harness, [
        {
          type: "assistantDelta",
          sessionRef: thread1.sessionRef,
          timestamp: new Date().toISOString(),
          text: `token ${index} `,
        },
        threadUpdate(thread1, { status: "running", preview: `token ${index}` }),
      ]);
    }

    await expect(
      window.locator(`.session-row[data-session-id="${thread1.sessionRef.sessionId}"]`),
    ).toHaveAttribute("data-sidebar-indicator", "running");
    await waitForQuietStatePushes(harness);
    const fullSize = await window.evaluate(
      async () => JSON.stringify(await globalThis.window.piApp!.getState()).length,
    );
    const log = await readStatePushLog(harness);
    expect(log.length).toBeGreaterThan(0);
    for (const push of log) {
      expect(push.kind).toBe("delta");
      expect(push.size).toBeLessThan(fullSize * 0.1);
    }
  } finally {
    await harness.close();
  }
});

test("a window that misses a push catches up with a full push", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWithWorkspace("delta-gap");
  try {
    await createNamedThread(window, "Thread C");
    await createNamedThread(window, "Thread B");
    await createNamedThread(window, "Thread A");
    await expect(window.locator(".chat-header__title")).toHaveText("Thread A");
    const threadB = await threadContext(window, "Thread B");
    const threadC = await threadContext(window, "Thread C");
    await waitForQuietStatePushes(harness).catch(() => undefined);
    await installStatePushLog(harness);

    await dropNextStatePush(harness);
    await emitTestSessionEvent(harness, threadUpdate(threadB, { title: "Missed title" }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await emitTestSessionEvent(harness, threadUpdate(threadC, { title: "After the gap" }));

    await expect(sidebarRow(window, "Missed title")).toBeVisible();
    await expect(sidebarRow(window, "After the gap")).toBeVisible();
    const kinds = (await readStatePushLog(harness)).map((push) => push.kind);
    const firstChange = kinds.indexOf("delta");
    expect(firstChange).toBeGreaterThanOrEqual(0);
    expect(kinds.slice(firstChange + 1)).toContain("full");
  } finally {
    await harness.close();
  }
});

test("a window whose renderer crashed gets a full push after it loads again", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWithWorkspace("delta-crash");
  try {
    await createNamedThread(window, "Thread B");
    await createNamedThread(window, "Thread A");
    await expect(window.locator(".chat-header__title")).toHaveText("Thread A");
    const threadB = await threadContext(window, "Thread B");
    await waitForQuietStatePushes(harness).catch(() => undefined);
    await installStatePushLog(harness);
    await clearStatePushLog(harness);

    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      const g = globalThis as unknown as { __piRendererGone?: boolean };
      g.__piRendererGone = false;
      const contents = BrowserWindow.getAllWindows()[0]!.webContents;
      contents.once("render-process-gone", () => {
        g.__piRendererGone = true;
      });
      contents.forcefullyCrashRenderer();
    });
    await expect
      .poll(() =>
        harness.electronApp.evaluate(
          () => (globalThis as unknown as { __piRendererGone?: boolean }).__piRendererGone,
        ),
      )
      .toBe(true);
    await emitTestSessionEvent(
      harness,
      threadUpdate(threadB, { title: "Renamed after the crash" }),
    );

    // The crashed page object is dead, so read the reloaded page from main.
    await expect
      .poll(
        () =>
          harness.electronApp.evaluate(({ BrowserWindow }) =>
            BrowserWindow.getAllWindows()[0]!
              .webContents.executeJavaScript(
                `Array.from(document.querySelectorAll(".session-row")).map((row) => row.textContent).join("|")`,
              )
              .catch(() => ""),
          ),
        { timeout: 30_000 },
      )
      .toContain("Renamed after the crash");
    const log = await readStatePushLog(harness);
    expect(log.length).toBeGreaterThan(0);
    expect(log[0]!.kind).toBe("full");
  } finally {
    await harness.close();
  }
});

async function openWindowViaShortcut(harness: DesktopHarness, source: Page): Promise<Page> {
  const existing = new Set(harness.electronApp.windows());
  const marker = `delta-window-${Date.now()}`;
  await source.evaluate((value) => {
    Object.assign(window, { __piGuiTestWindowMarker: value });
  }, marker);
  const sourceIndex = await harness.electronApp.evaluate(async ({ BrowserWindow }, value) => {
    const windows = BrowserWindow.getAllWindows();
    for (const [index, candidate] of windows.entries()) {
      const found: unknown = await candidate.webContents
        .executeJavaScript("window.__piGuiTestWindowMarker", true)
        .catch(() => undefined);
      if (found === value) return index;
    }
    return -1;
  }, marker);
  await harness.electronApp.evaluate(
    ({ BrowserWindow }, payload) => {
      BrowserWindow.getAllWindows()[payload.sourceIndex]?.webContents.sendInputEvent({
        type: "keyDown",
        keyCode: "n",
        modifiers: [payload.modifier, "shift"],
      });
    },
    { sourceIndex, modifier: platformModifier },
  );
  await expect
    .poll(() => harness.electronApp.windows().length, { timeout: 15_000 })
    .toBe(existing.size + 1);
  const opened = harness.electronApp.windows().find((candidate) => !existing.has(candidate))!;
  await opened.waitForFunction(() => Boolean(globalThis.window.piApp), undefined, {
    timeout: 15_000,
  });
  return opened;
}

test("two windows with different threads both get correct changes", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWithWorkspace("delta-two-windows");
  try {
    await createNamedThread(window, "Thread C");
    await createNamedThread(window, "Thread B");
    await createNamedThread(window, "Thread A");
    await expect(window.locator(".chat-header__title")).toHaveText("Thread A");
    const second = await openWindowViaShortcut(harness, window);
    await expect(second.locator(".chat-header__title")).toHaveText("Thread A");
    await sidebarRow(second, "Thread B").locator(".session-row__select").click();
    await expect(second.locator(".chat-header__title")).toHaveText("Thread B");
    await expect(window.locator(".chat-header__title")).toHaveText("Thread A");

    const threadB = await threadContext(window, "Thread B");
    const threadC = await threadContext(window, "Thread C");
    await emitTestSessionEvent(harness, threadUpdate(threadC, { title: "Seen in both" }));
    await emitTestSessionEvent(harness, threadUpdate(threadB, { title: "Beta renamed" }));

    for (const page of [window, second]) {
      await expect(sidebarRow(page, "Seen in both")).toBeVisible();
      await expect(sidebarRow(page, "Beta renamed")).toBeVisible();
    }
    await expect(window.locator(".chat-header__title")).toHaveText("Thread A");
    await expect(second.locator(".chat-header__title")).toHaveText("Beta renamed");
  } finally {
    await harness.close();
  }
});
