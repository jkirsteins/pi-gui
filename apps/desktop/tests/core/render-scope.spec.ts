import { expect, test, type Page } from "@playwright/test";
import {
  createSessionViaIpc,
  emitTestSessionEvents,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  installStatePushLog,
  readStatePushLog,
  threadContext,
  threadUpdate,
  waitForQuietStatePushes,
  type ThreadContext,
} from "../helpers/state-push-log";

const THREAD_TITLES = ["Thread A", "Thread B", "Thread C", "Thread D", "Thread E"] as const;

type RenderCounts = Record<string, number>;

interface Scene {
  readonly harness: DesktopHarness;
  readonly window: Page;
  readonly threads: Record<(typeof THREAD_TITLES)[number], ThreadContext>;
}

function rowKey(thread: ThreadContext): string {
  return `row:${thread.sessionRef.workspaceId}:${thread.sessionRef.sessionId}`;
}

async function readCounts(window: Page): Promise<RenderCounts> {
  return window.evaluate(() => ({
    ...((globalThis as { __piRenderCounts?: RenderCounts }).__piRenderCounts ?? {}),
  }));
}

async function resetCounts(window: Page): Promise<void> {
  await window.evaluate(() => {
    (globalThis as { __piRenderCounts?: RenderCounts }).__piRenderCounts = {};
  });
}

/** Waits until the page stops rendering, then clears the counts. */
async function settleAndResetCounts(window: Page): Promise<void> {
  for (;;) {
    const before = JSON.stringify(await readCounts(window));
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (JSON.stringify(await readCounts(window)) === before) {
      break;
    }
  }
  await resetCounts(window);
}

async function withScene(
  name: string,
  body: (scene: Scene) => Promise<void>,
  beforeThreads?: (window: Page) => Promise<void>,
): Promise<void> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
    envOverrides: { PI_APP_TEST_RENDER_COUNTS: "1" },
  });
  try {
    const window = await harness.firstWindow();
    const state = await getDesktopState(window);
    const workspaceId = state.selectedWorkspaceId || state.workspaces[0]!.id;
    await beforeThreads?.(window);
    for (const title of THREAD_TITLES) {
      await createSessionViaIpc(window, workspaceId, title);
    }
    await expect(window.locator(".chat-header__title")).toHaveText("Thread E");
    const entries = await Promise.all(
      THREAD_TITLES.map(async (title) => [title, await threadContext(window, title)] as const),
    );
    await body({ harness, window, threads: Object.fromEntries(entries) as Scene["threads"] });
  } finally {
    await harness.close();
  }
}

test("a push for one thread re-renders only that thread's row", async () => {
  test.setTimeout(120_000);
  await withScene("render-scope-one-thread", async ({ harness, window, threads }) => {
    await waitForQuietStatePushes(harness).catch(() => undefined);
    await settleAndResetCounts(window);

    const events = Array.from({ length: 20 }, (_, index) => [
      {
        type: "assistantDelta" as const,
        sessionRef: threads["Thread A"].sessionRef,
        timestamp: new Date().toISOString(),
        text: `token ${index} `,
      },
      threadUpdate(threads["Thread A"], { status: "running", preview: `token ${index}` }),
    ]).flat();
    await emitTestSessionEvents(harness, events);

    const rowA = window.locator(
      `.session-row[data-session-id="${threads["Thread A"].sessionRef.sessionId}"]`,
    );
    await expect(rowA).toHaveAttribute("data-sidebar-indicator", "running");
    await waitForQuietStatePushes(harness).catch(() => undefined);
    const counts = await readCounts(window);
    expect(counts[rowKey(threads["Thread A"])] ?? 0).toBeGreaterThanOrEqual(1);
    for (const title of ["Thread B", "Thread C", "Thread D", "Thread E"] as const) {
      expect(counts[rowKey(threads[title])] ?? 0, `row ${title}`).toBe(0);
    }
    expect(counts.timeline ?? 0).toBe(0);
  });
});

test("typing while two threads stream", async () => {
  test.setTimeout(120_000);
  await withScene("render-scope-typing", async ({ harness, window, threads }) => {
    await waitForQuietStatePushes(harness).catch(() => undefined);
    await installStatePushLog(harness);
    await window.evaluate(() => {
      const g = globalThis as {
        __pagePushes?: number;
        __pushInputs?: { length: number; ids: string[] }[];
      };
      g.__pagePushes = 0;
      g.__pushInputs = [];
      globalThis.window.piApp?.onStateChanged((push) => {
        g.__pagePushes = (g.__pagePushes ?? 0) + 1;
        const sessions =
          push.kind === "full"
            ? push.state.workspaces.flatMap((workspace) => workspace.sessions)
            : (push.delta.workspaces?.changed ?? []).flatMap((change) => change.sessions ?? []);
        g.__pushInputs?.push({
          length:
            document.querySelector<HTMLTextAreaElement>('[data-testid="composer"]')?.value.length ??
            -1,
          ids: sessions.map((session) => session.id),
        });
      });
    });
    await settleAndResetCounts(window);

    const streaming = [threads["Thread A"], threads["Thread B"]];
    await harness.electronApp.evaluate((_, payload) => {
      const g = globalThis as unknown as {
        __PI_APP_TEST_HOOKS?: { emitSessionEvent?: (event: unknown) => Promise<void> };
        __piStreamTimer?: ReturnType<typeof setInterval>;
      };
      let tick = 0;
      g.__piStreamTimer = setInterval(() => {
        tick += 1;
        for (const thread of payload) {
          const timestamp = new Date().toISOString();
          g.__PI_APP_TEST_HOOKS
            ?.emitSessionEvent?.({
              type: "assistantDelta",
              sessionRef: thread.sessionRef,
              timestamp,
              text: `tick ${tick} `,
            })
            ?.catch(() => undefined);
          g.__PI_APP_TEST_HOOKS
            ?.emitSessionEvent?.({
              type: "sessionUpdated",
              sessionRef: thread.sessionRef,
              timestamp,
              runId: "run-1",
              snapshot: {
                ref: thread.sessionRef,
                workspace: thread.workspace,
                title: thread.title,
                status: "running",
                updatedAt: timestamp,
                preview: `tick ${tick}`,
                runningRunId: "run-1",
              },
            })
            ?.catch(() => undefined);
        }
      }, 15);
    }, streaming);

    let observed: {
      counts: RenderCounts;
      pagePushes: number;
      pushInputs: { length: number; ids: string[] }[];
    };
    try {
      // Both threads stream before typing starts.
      for (const thread of streaming) {
        await expect
          .poll(() =>
            window
              .locator(`.session-row[data-session-id="${thread.sessionRef.sessionId}"]`)
              .getAttribute("data-sidebar-indicator"),
          )
          .toBe("running");
      }
      const text = "abcdefghijklmnopqrstuvwxyzabcdefghijklmn";
      expect(text).toHaveLength(40);
      const composer = window.getByTestId("composer");
      await window.evaluate(() => {
        const g = globalThis as {
          __piRenderCounts?: RenderCounts;
          __pagePushes?: number;
          __pushInputs?: { length: number; ids: string[] }[];
        };
        g.__piRenderCounts = {};
        g.__pagePushes = 0;
        g.__pushInputs = [];
      });
      await composer.pressSequentially(text);
      await expect(composer).toHaveValue(text);
      // Read at once, while the streams still run, so the counts cover the typing only.
      observed = await window.evaluate(() => {
        const g = globalThis as {
          __piRenderCounts?: RenderCounts;
          __pagePushes?: number;
          __pushInputs?: { length: number; ids: string[] }[];
        };
        return {
          counts: { ...(g.__piRenderCounts ?? {}) },
          pagePushes: g.__pagePushes ?? 0,
          pushInputs: [...(g.__pushInputs ?? [])],
        };
      });
    } finally {
      await harness.electronApp.evaluate(() => {
        const g = globalThis as unknown as { __piStreamTimer?: ReturnType<typeof setInterval> };
        if (g.__piStreamTimer) clearInterval(g.__piStreamTimer);
      });
    }

    const { counts, pagePushes, pushInputs } = observed;
    const duringTyping = pushInputs.filter((entry) => entry.length > 0 && entry.length < 40);
    expect(
      duringTyping.some((entry) => entry.ids.includes(threads["Thread A"].sessionRef.sessionId)),
      "a push naming A arrived while typing",
    ).toBe(true);
    expect(
      duringTyping.some((entry) => entry.ids.includes(threads["Thread B"].sessionRef.sessionId)),
      "a push naming B arrived while typing",
    ).toBe(true);
    expect(pagePushes).toBeGreaterThan(0);
    expect(counts.composer ?? 0).toBeGreaterThanOrEqual(20);
    expect(counts.timeline ?? 0).toBe(0);
    expect(counts[rowKey(threads["Thread C"])] ?? 0).toBe(0);
    expect(counts[rowKey(threads["Thread D"])] ?? 0).toBe(0);
    expect(counts.sidebar ?? 0).toBeLessThanOrEqual(pagePushes);
    const log = await readStatePushLog(harness);
    for (let index = 1; index < log.length; index += 1) {
      expect(log[index]!.at - log[index - 1]!.at).toBeGreaterThanOrEqual(48);
    }
  });
});

test("an idle row's time label advances without a row render", async () => {
  test.setTimeout(120_000);
  await withScene(
    "render-scope-time-label",
    async ({ window, harness, threads }) => {
      await waitForQuietStatePushes(harness).catch(() => undefined);
      const rowA = window.locator(
        `.session-row[data-session-id="${threads["Thread A"].sessionRef.sessionId}"]`,
      );
      const label = rowA.locator(".session-row__time");
      await expect(label).toHaveText("now");
      await window.clock.pauseAt(new Date(Date.now() + 1_000));
      await settleAndResetCounts(window);

      await window.clock.runFor("05:00");

      await expect(label).toHaveText("5m");
      const counts = await readCounts(window);
      expect(counts[rowKey(threads["Thread A"])] ?? 0).toBe(0);
    },
    async (window) => {
      await window.clock.install();
    },
  );
});
