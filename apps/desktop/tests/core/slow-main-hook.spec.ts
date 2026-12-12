import { expect, test } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  clearSlowMainIpc,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  readMainIpcCalls,
  releaseMainIpc,
  slowMainIpc,
  waitForMainIpcCalls,
} from "../helpers/electron-app";

// These specs drive window.piApp directly because they test the control, not a user flow.

test("a delay on every channel slows every call", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    await getDesktopState(window);
    await slowMainIpc(harness, { channels: "all", delayMs: 2000 });

    const timed = await window.evaluate(async () => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      const pingStart = performance.now();
      const ping = await app.ping();
      const pingMs = performance.now() - pingStart;
      const stateStart = performance.now();
      const state = await app.getState();
      const stateMs = performance.now() - stateStart;
      return { ping, pingMs, stateMs, hasWorkspaces: Array.isArray(state.workspaces) };
    });
    expect(timed.ping).toBe("pi desktop ready");
    expect(timed.hasWorkspaces).toBe(true);
    expect(timed.pingMs).toBeGreaterThanOrEqual(2000);
    expect(timed.stateMs).toBeGreaterThanOrEqual(2000);

    await clearSlowMainIpc(harness);
    const callsBefore = await readMainIpcCalls(harness, desktopIpc.ping);
    expect(await window.evaluate(() => globalThis.window.piApp?.ping())).toBe("pi desktop ready");
    expect(await readMainIpcCalls(harness, desktopIpc.ping)).toBe(callsBefore);
  } finally {
    await harness.close();
  }
});

test("a held call answers only after release while other calls answer", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    const before = await getDesktopState(window);
    const target = before.threadGrouping === "time" ? "workspace" : "time";
    await slowMainIpc(harness, { channels: [desktopIpc.setThreadGrouping], hold: true });

    await window.evaluate((grouping) => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      const probe = globalThis as unknown as {
        __groupingCall: Promise<unknown>;
        __groupingSettled: boolean;
      };
      probe.__groupingSettled = false;
      probe.__groupingCall = app.setThreadGrouping(grouping).finally(() => {
        probe.__groupingSettled = true;
      });
    }, target);
    await waitForMainIpcCalls(harness, desktopIpc.setThreadGrouping, 1);

    expect(await window.evaluate(() => globalThis.window.piApp?.ping())).toBe("pi desktop ready");
    expect((await getDesktopState(window)).threadGrouping).toBe(before.threadGrouping);
    expect(
      await window.evaluate(
        () => (globalThis as unknown as { __groupingSettled: boolean }).__groupingSettled,
      ),
    ).toBe(false);

    await releaseMainIpc(harness, desktopIpc.setThreadGrouping);
    await window.evaluate(
      () => (globalThis as unknown as { __groupingCall: Promise<unknown> }).__groupingCall,
    );
    expect((await getDesktopState(window)).threadGrouping).toBe(target);
  } finally {
    await harness.close();
  }
});

test("a failing channel rejects with the given message and runs no work", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    const before = await getDesktopState(window);
    const target = before.threadGrouping === "time" ? "workspace" : "time";
    await slowMainIpc(harness, {
      channels: [desktopIpc.setThreadGrouping],
      failWith: "forced grouping failure",
    });

    const message = await window.evaluate(async (grouping) => {
      try {
        await globalThis.window.piApp?.setThreadGrouping(grouping);
        return "resolved";
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    }, target);
    expect(message).toContain("forced grouping failure");
    expect((await getDesktopState(window)).threadGrouping).toBe(before.threadGrouping);
  } finally {
    await harness.close();
  }
});

test("clearing the control frees a call that is still in its delay", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    await getDesktopState(window);
    await slowMainIpc(harness, { channels: [desktopIpc.ping], delayMs: 600_000, hold: true });
    await window.evaluate(() => {
      const probe = globalThis as unknown as { __pingCall: Promise<string | undefined> };
      probe.__pingCall = globalThis.window.piApp!.ping();
    });
    await waitForMainIpcCalls(harness, desktopIpc.ping, 1);

    await clearSlowMainIpc(harness);
    await releaseMainIpc(harness, desktopIpc.ping);

    expect(
      await window.evaluate(
        () => (globalThis as unknown as { __pingCall: Promise<string> }).__pingCall,
      ),
    ).toBe("pi desktop ready");
    expect(await window.evaluate(() => globalThis.window.piApp?.ping())).toBe("pi desktop ready");
  } finally {
    await harness.close();
  }
});

test("a finished delay leaves no cancellation callback", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    await getDesktopState(window);
    await slowMainIpc(harness, { channels: [desktopIpc.ping], delayMs: 300 });

    for (let i = 0; i < 3; i += 1) {
      expect(await window.evaluate(() => globalThis.window.piApp?.ping())).toBe("pi desktop ready");
    }

    const pending = await harness.electronApp.evaluate((_electron, channel) => {
      const store = globalThis as typeof globalThis & {
        __PI_TEST_IPC_INVOKE_CONTROL__?: Record<string, { delayResolvers: unknown[] }>;
      };
      return store.__PI_TEST_IPC_INVOKE_CONTROL__?.[channel]?.delayResolvers.length;
    }, desktopIpc.ping);
    expect(pending).toBe(0);
  } finally {
    await harness.close();
  }
});
