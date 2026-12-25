import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  clickSession,
  createNamedThread,
  getDesktopState,
  getSelectedTranscript,
  makeWorkspace,
  waitForRendererToApplyReplies,
} from "../helpers/electron-app";
import {
  firstUser,
  endsWithToolResult,
  startStopWorkRig,
  type StopWorkRig,
} from "../helpers/stop-work-rig";
import { threadContext } from "../helpers/state-push-log";
import type { ScriptedChatRequest, ScriptedReply } from "../helpers/scripted-openai-server";

process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

type Hooks = Record<string, (...args: never[]) => unknown>;

function callHook<T>(rig: StopWorkRig, name: string, arg?: unknown): Promise<T> {
  return rig.harness.electronApp.evaluate(
    (_electron, args: { name: string; arg: unknown }) => {
      const hooks = (globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }).__PI_APP_TEST_HOOKS;
      return (hooks[args.name] as (value?: unknown) => unknown)(args.arg) as never;
    },
    { name, arg },
  ) as Promise<T>;
}

function heldReply(release: Promise<void>): ScriptedReply {
  return { stream: ["Done.", " What's next?"], intervalMs: 10, finish: release };
}

async function expectIdle(window: Page, ref: SessionRef): Promise<void> {
  await expect(window.getByRole("button", { name: "Send message" })).toBeVisible({
    timeout: 2_000,
  });
  await expect(window.locator(".chat-header__status")).not.toContainText("Working");
  await expect(window.getByTestId("timeline-working")).toHaveCount(0);
  await expect(
    window.locator(`[data-session-id="${ref.sessionId}"][data-sidebar-indicator="running"]`),
  ).toHaveCount(0);
}

async function statusOf(window: Page, ref: SessionRef): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === ref.sessionId)?.status;
}

async function send(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

test("a refresh that read the thread list during the run does not bring Working back", async () => {
  test.setTimeout(120_000);
  const release = deferred();
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("run-end-refresh"),
    reply: () => heldReply(release.promise),
  });
  try {
    const { window } = rig;
    await createNamedThread(window, "Refresh thread");
    const { sessionRef } = await threadContext(window, "Refresh thread");
    await send(window, "go");
    await expect(window.getByRole("button", { name: "Stop run" })).toBeVisible({ timeout: 30_000 });
    await callHook(rig, "holdStateRefreshes");
    release.resolve();
    await expectIdle(window, sessionRef);
    await expect.poll(() => callHook<boolean>(rig, "stateRefreshHeld")).toBe(true);
    await callHook(rig, "releaseStateRefreshes");
    await waitForRendererToApplyReplies(window);
    await expectIdle(window, sessionRef);
    expect(await statusOf(window, sessionRef)).toBe("idle");
  } finally {
    release.resolve();
    await rig.close();
  }
});

test("opening a thread whose run ends during the opening does not bring Working back", async () => {
  test.setTimeout(120_000);
  const release = deferred();
  const reply = (request: ScriptedChatRequest): ScriptedReply =>
    endsWithToolResult(request)
      ? { text: "Done. What's next?" }
      : { tool: "bash", args: { command: "echo hi" }, hold: release.promise };
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("run-end-hydration"),
    reply,
  });
  try {
    const { window } = rig;
    await createNamedThread(window, "Missed");
    const missed = await threadContext(window, "Missed");
    await createNamedThread(window, "Other thread");
    await rig.harness.electronApp.evaluate(
      (_electron, args: { ref: SessionRef; text: string }) =>
        (
          globalThis as unknown as {
            __PI_APP_TEST_HOOKS: { sendUnheard(ref: SessionRef, text: string): void };
          }
        ).__PI_APP_TEST_HOOKS.sendUnheard(args.ref, args.text),
      { ref: missed.sessionRef, text: "go" },
    );
    await expect
      .poll(() => rig.server.requests.filter((request) => firstUser(request) === "go").length, {
        timeout: 60_000,
      })
      .toBeGreaterThanOrEqual(1);
    await callHook(rig, "holdSelectionHydrations");
    await clickSession(window, "Missed");
    await expect.poll(() => callHook<boolean>(rig, "selectionHydrationHeld")).toBe(true);
    release.resolve();
    await expect
      .poll(async () => JSON.stringify((await getSelectedTranscript(window))?.transcript ?? []), {
        timeout: 30_000,
      })
      .toMatch(/Used 1 tool/);
    expect(JSON.stringify((await getSelectedTranscript(window))?.transcript)).toContain(
      "Done. What's next?",
    );
    await expect(window.getByRole("button", { name: "Send message" })).toBeVisible();
    await callHook(rig, "releaseSelectionHydrations");
    await waitForRendererToApplyReplies(window);
    await expectIdle(window, missed.sessionRef);
    expect(await statusOf(window, missed.sessionRef)).toBe("idle");
  } finally {
    release.resolve();
    await rig.close();
  }
});
