import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { RuntimeClient } from "@pi-gui/pi-sdk-driver";
import type { SessionDriverEvent, SessionQueuedMessage, SessionRef } from "@pi-gui/session-driver";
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
  readMainIpcCalls,
  releaseMainIpc,
  seedAgentDir,
  seedGpt5Model,
  slowMainIpc,
  stubNextOpenDialog,
  waitForMainIpcCalls,
  writeTinyPng,
  type DesktopHarness,
} from "../helpers/electron-app";

const proofDir = process.env.PI_APP_RESPONSIVE_PROOF_DIR;

async function captureProof(window: Page, filename: string): Promise<void> {
  if (!proofDir) return;
  await mkdir(proofDir, { recursive: true });
  await window.screenshot({ path: join(proofDir, filename) });
}

async function launchThread(name: string) {
  const workspacePath = await makeWorkspace(name);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await seedGpt5Model(agentDir);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Composer actions");
  return { harness, window, workspacePath };
}

async function hold(harness: DesktopHarness, channel: string, failWith?: string) {
  await slowMainIpc(harness, { channels: [channel], hold: true, failWith });
}

/** The ms from the `event` that `act` makes until the text shows (or no longer shows) in a frame. */
async function msToShow(
  window: Page,
  event: "click" | "drop",
  result: { readonly selector: string; readonly text: string; readonly shown: boolean },
  act: () => Promise<unknown>,
): Promise<number> {
  const elapsed = window.evaluate(
    ({ event, selector, text, shown }) =>
      new Promise<number>((resolve) => {
        const start = () => {
          const at = performance.now();
          const frame = () => {
            const found = [...document.querySelectorAll(selector)].some((element) =>
              element.textContent?.includes(text),
            );
            if (found === shown) resolve(performance.now() - at);
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        };
        addEventListener(event, start, { capture: true, once: true });
      }),
    { event, ...result },
  );
  await act();
  return elapsed;
}

// A round trip to main: any IPC call sent before it has reached main when it returns.
async function ping(window: Page) {
  await window.evaluate(() => globalThis.window.piApp?.ping());
}

const sendButton = (window: Page) => window.getByTestId("send");
const actionStatus = (window: Page, name: RegExp) =>
  window.locator(".composer__actions").getByRole("status", { name });
const actionErrors = (window: Page) => window.getByTestId("composer-action-errors");
const alertUnder = (row: Locator): Locator =>
  row.locator("xpath=following-sibling::*[1][@role='alert']");

/**
 * Replaces the thread's driver requests: a send emits `running` and then waits. A stop ends it
 * ("hang"). Or the test calls `__failPendingTestSend()` in main, which ends it with an error, so
 * the send fails after the thread already showed as running ("fail").
 */
async function installControlledDriver(harness: DesktopHarness, window: Page): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  if (!workspace) throw new Error("Expected a selected workspace");
  await harness.electronApp.evaluate(
    async ({ ipcMain }, input) => {
      type InvokeHandler = (...args: unknown[]) => unknown;
      const handlers = (
        ipcMain as typeof ipcMain & { readonly _invokeHandlers?: Map<string, InvokeHandler> }
      )._invokeHandlers;
      const submit = handlers?.get(input.submitChannel);
      if (!handlers || !submit) throw new Error("Missing submit handler");
      handlers.set(input.submitChannel, (...args: unknown[]) => {
        const answered = Promise.resolve(submit(...args));
        (globalThis as { __lastTestSubmission?: Promise<unknown> }).__lastTestSubmission = answered;
        return answered;
      });
      const { createRequire } = process.getBuiltinModule("module");
      const load = createRequire(input.entry);
      const { RuntimeClient: Client } = load("@pi-gui/pi-sdk-driver") as {
        RuntimeClient: typeof RuntimeClient;
      };
      const patches: Record<string, (params: unknown[]) => Promise<unknown>> = {};
      const forwardRequest = Client.prototype.request;
      Client.prototype.request = function (this: unknown, method, params, options) {
        const patch = patches[method];
        return patch
          ? patch([...(params ?? [])])
          : forwardRequest.call(this as RuntimeClient, method, params, options);
      } as typeof forwardRequest;
      const hooks = (
        globalThis as {
          __PI_APP_TEST_HOOKS?: { emitSessionEvent(event: SessionDriverEvent): Promise<void> };
        }
      ).__PI_APP_TEST_HOOKS;
      if (!hooks) throw new Error("Test event hook unavailable");
      const emit = (ref: SessionRef, status: "running" | "idle") =>
        hooks.emitSessionEvent({
          type: "sessionUpdated",
          sessionRef: ref,
          timestamp: new Date().toISOString(),
          snapshot: {
            ref,
            workspace: { workspaceId: ref.workspaceId, path: input.workspacePath },
            title: input.title,
            status,
            updatedAt: new Date().toISOString(),
          },
        });
      let endSend: ((error?: Error) => void) | undefined;
      patches.sendUserMessage = async function ([ref]: [SessionRef]) {
        const ended = new Promise<void>((resolveSend, rejectSend) => {
          endSend = (error) => (error ? rejectSend(error) : resolveSend());
        });
        await emit(ref, "running");
        try {
          await ended;
        } finally {
          await emit(ref, "idle");
        }
      };
      patches.cancelCurrentRun = async function ([ref]: [SessionRef]) {
        await emit(ref, "idle");
        endSend?.();
      };
      patches.replaceQueuedMessages = async () => undefined;
      (globalThis as { __completePendingTestSend?: () => void }).__completePendingTestSend = () =>
        endSend?.();
      (globalThis as { __failPendingTestSend?: () => void }).__failPendingTestSend = () =>
        endSend?.(new Error("forced late send failure"));
    },
    {
      entry: resolve("apps/desktop/out/main/main.js"),
      workspacePath: workspace.path,
      title: "Composer actions",
      submitChannel: desktopIpc.submitComposer,
    },
  );
}

test("a held send shows progress and a second send runs nothing", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-held-send");
  try {
    await installControlledDriver(harness, window);
    await hold(harness, desktopIpc.updateComposerDraft);
    await hold(harness, desktopIpc.submitComposer);
    const composer = window.getByTestId("composer");

    await composer.fill("first message");
    await sendButton(window).dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await composer.fill("second message");
    await composer.press("Enter");
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.submitComposer)).toBe(1);

    const send = window.getByRole("button", { name: "Send message" });
    await expect(send).toBeDisabled();
    await expect(send).toHaveAttribute("aria-busy", "true");
    await expect(actionStatus(window, /^Sending/)).toBeVisible();
    await expect(composer).toHaveValue("second message");
    await captureProof(window, "composer-send-pending.png");

    // A typed local command and the slash menu are held back like a second message.
    for (const { text, menu } of [
      { text: "/tree ", menu: false },
      { text: "/tree", menu: true },
    ]) {
      await composer.fill(text);
      if (menu) await expect(window.getByTestId("slash-menu")).toContainText("Tree");
      else await expect(window.getByTestId("slash-menu")).toHaveCount(0);
      await composer.press("Enter");
      await ping(window);
      await expect(window.getByTestId("tree-modal")).toHaveCount(0);
      await expect(composer).toHaveValue(text);
      expect(await readMainIpcCalls(harness, desktopIpc.submitComposer)).toBe(1);
    }
    await composer.fill("second message");

    await releaseMainIpc(harness, desktopIpc.submitComposer);
    await expect(window.getByTestId("transcript")).toContainText("first message");
    await expect(actionStatus(window, /^Sending/)).toHaveCount(0);

    await harness.electronApp.evaluate(async () => {
      const hooks = globalThis as {
        __completePendingTestSend?: () => void;
        __lastTestSubmission?: Promise<unknown>;
      };
      hooks.__completePendingTestSend?.();
      await hooks.__lastTestSubmission;
    });
    // Main's answer reaches the renderer before this ping's answer; two frames let React commit.
    await ping(window);
    await window.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(composer).toHaveValue("second message");
  } finally {
    await harness.close();
  }
});

test("a send stops being pending once the thread runs, and a double click does not stop it", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-double-click");
  try {
    await installControlledDriver(harness, window);
    await slowMainIpc(harness, { channels: [desktopIpc.cancelCurrentRun] });
    await hold(harness, desktopIpc.submitComposer);
    const composer = window.getByTestId("composer");

    await composer.fill("a message to an idle thread");
    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await expect(actionStatus(window, /^Sending/)).toBeVisible();
    await releaseMainIpc(harness, desktopIpc.submitComposer);

    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await expect(sendButton(window)).not.toHaveAttribute("aria-busy", "true");
    await expect(actionStatus(window, /^Sending/)).toHaveCount(0);

    // The first send is still unanswered: without the early release this follow-up is skipped.
    // Hold it too: main's answer would refresh the thread from the real catalog, which is idle.
    await hold(harness, desktopIpc.submitComposer);
    await composer.fill("follow up while running");
    await composer.press("Enter");
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 2);
    await expect(composer).toHaveValue("");
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");

    const box = await sendButton(window).boundingBox();
    if (!box) throw new Error("The send button has no box");
    await window.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await window.mouse.down({ clickCount: 2 });
    await window.mouse.up({ clickCount: 2 });
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.cancelCurrentRun)).toBe(0);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");

    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.cancelCurrentRun, 1);
    expect(await readMainIpcCalls(harness, desktopIpc.cancelCurrentRun)).toBe(1);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
  } finally {
    await harness.close();
  }
});

test("a held stop shows progress, runs once and reports a failure while a follow-up send is pending", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-held-stop");
  try {
    await installControlledDriver(harness, window);
    const composer = window.getByTestId("composer");

    await composer.fill("first message");
    await sendButton(window).click();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");

    await hold(harness, desktopIpc.submitComposer);
    await hold(harness, desktopIpc.cancelCurrentRun, "forced stop failure");
    await composer.fill("follow up");
    await composer.press("Enter");
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");

    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.cancelCurrentRun, 1);
    await expect(sendButton(window)).toHaveAttribute("aria-busy", "true");
    await expect(actionStatus(window, /^Stopping/)).toBeVisible();
    await composer.press("Enter");
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.cancelCurrentRun)).toBe(1);

    await releaseMainIpc(harness, desktopIpc.cancelCurrentRun);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await expect(actionErrors(window).getByRole("alert")).toContainText("forced stop failure");
    await captureProof(window, "composer-stop-failed.png");

    await hold(harness, desktopIpc.cancelCurrentRun);
    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.cancelCurrentRun, 2);
    await releaseMainIpc(harness, desktopIpc.cancelCurrentRun);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(actionStatus(window, /^Stopping/)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a stopping thread says so at once and a failed stop says Working again", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-stopping");
  try {
    await installControlledDriver(harness, window);
    const composer = window.getByTestId("composer");
    const working = window.getByTestId("timeline-working");
    const status = window.locator(".chat-header__status");
    const stop = window.getByRole("button", { name: "Stop run" });

    await composer.fill("first message");
    await sendButton(window).click();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await expect(working).toContainText("Working");

    await hold(harness, desktopIpc.cancelCurrentRun, "forced stop failure");
    await window.evaluate(() => {
      const record: { click?: number; working?: number; status?: number } = {};
      (globalThis as { __stopTimes?: typeof record }).__stopTimes = record;
      document.addEventListener("click", () => (record.click = performance.now()), {
        capture: true,
        once: true,
      });
      const says = (selector: string) =>
        document.querySelector(selector)?.textContent === "Stopping...";
      new MutationObserver(() => {
        if (says('[data-testid="timeline-working"]')) record.working ??= performance.now();
        if (says(".chat-header__status")) record.status ??= performance.now();
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await stop.click();
    await expect(working).toHaveText("Stopping...");
    await expect(status).toHaveText("Stopping...");
    const times = await window.evaluate(
      () =>
        (globalThis as { __stopTimes?: { click: number; working: number; status: number } })
          .__stopTimes!,
    );
    expect(times.working - times.click).toBeLessThanOrEqual(100);
    expect(times.status - times.click).toBeLessThanOrEqual(100);

    await expect(stop).toBeDisabled();
    await composer.press("Enter");
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.cancelCurrentRun)).toBe(1);
    await composer.fill("kept text");
    await expect(composer).toHaveValue("kept text");
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(sendButton(window)).toBeEnabled();

    await composer.fill("");
    await releaseMainIpc(harness, desktopIpc.cancelCurrentRun);
    await expect(working).toContainText("Working");
    await expect(status).toContainText("Working");
    await expect(stop).toBeEnabled();
    await expect(actionErrors(window).getByRole("alert")).toContainText("forced stop failure");

    await hold(harness, desktopIpc.cancelCurrentRun);
    await stop.click();
    await expect(working).toHaveText("Stopping...");
    await releaseMainIpc(harness, desktopIpc.cancelCurrentRun);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Send message");
    await expect(working).toHaveCount(0);
    await expect(window.getByText("Stopping...", { exact: true })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a send that fails after the thread showed running still shows its error", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-late-failure");
  try {
    await installControlledDriver(harness, window);
    await hold(harness, desktopIpc.submitComposer);
    const composer = window.getByTestId("composer");

    await composer.fill("late failure text");
    await sendButton(window).click();
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await expect(actionStatus(window, /^Sending/)).toBeVisible();
    await releaseMainIpc(harness, desktopIpc.submitComposer);
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");
    await expect(actionStatus(window, /^Sending/)).toHaveCount(0);

    await harness.electronApp.evaluate(() =>
      (globalThis as { __failPendingTestSend?: () => void }).__failPendingTestSend?.(),
    );
    const status = window.getByTestId("send-status");
    await expect(status).toContainText("Failed to send");
    await expect(status).toContainText("forced late send failure");
    await expect(composer).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("an older failed send and a newer rejected send", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-rollback-race");
  try {
    await installControlledDriver(harness, window);
    const composer = window.getByTestId("composer");

    await composer.fill("first attempt");
    await sendButton(window).click();
    await expect(sendButton(window)).toHaveAttribute("aria-label", "Stop run");

    await hold(harness, desktopIpc.submitComposer, "forced send failure");
    await composer.fill("second attempt");
    await composer.press("Enter");
    await waitForMainIpcCalls(harness, desktopIpc.submitComposer, 1);
    await expect(composer).toHaveValue("");

    await harness.electronApp.evaluate(() =>
      (globalThis as { __failPendingTestSend?: () => void }).__failPendingTestSend?.(),
    );
    const failed = window.getByTestId("send-status").filter({ hasText: "Failed to send" });
    await expect(failed).toHaveCount(1);
    await expect(composer).toHaveValue("");

    await releaseMainIpc(harness, desktopIpc.submitComposer);
    await expect(failed).toHaveCount(2);
    await expect(failed.last()).toContainText("forced send failure");
    await expect(failed.last()).not.toContainText("Error invoking remote method");
    const rows = window.locator(".timeline-item--user");
    await expect(rows.filter({ hasText: "first attempt" })).toHaveCount(1);
    await expect(rows.last()).toContainText("second attempt");
    await expect(composer).toHaveValue("");
    expect((await getDesktopState(window)).composerDraft).toBe("");
    await expect(actionErrors(window)).toHaveCount(0);
    await captureProof(window, "composer-send-failed.png");
  } finally {
    await harness.close();
  }
});

test("picking and removing attachments show progress and errors in the composer", async () => {
  test.setTimeout(90_000);
  const { harness, window, workspacePath } = await launchThread("composer-attachments");
  try {
    const pngPath = join(workspacePath, "pick.png");
    await writeTinyPng(pngPath);
    await hold(harness, desktopIpc.pickComposerAttachments, "forced pick failure");
    await stubNextOpenDialog(harness, [pngPath]);

    const attach = window.getByRole("button", { name: "Attach files" });
    await attach.dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.pickComposerAttachments, 1);
    await expect(attach).toBeDisabled();
    await expect(attach).toHaveAttribute("aria-busy", "true");
    await expect(actionStatus(window, /^Adding attachments/)).toBeVisible();
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.pickComposerAttachments)).toBe(1);

    await releaseMainIpc(harness, desktopIpc.pickComposerAttachments);
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    await expect(actionErrors(window).getByRole("alert")).toContainText("forced pick failure");

    await slowMainIpc(harness, { channels: [desktopIpc.pickComposerAttachments] });
    await stubNextOpenDialog(harness, [pngPath]);
    await attach.click();
    await expect(window.locator(".composer-attachment")).toHaveCount(1);

    await hold(harness, desktopIpc.removeComposerAttachment, "forced remove failure");
    const remove = window.getByRole("button", { name: "Remove pick.png" });
    const gone = { selector: '[aria-label="Remove pick.png"]', text: "", shown: false };
    expect(await msToShow(window, "click", gone, () => remove.dblclick())).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.removeComposerAttachment, 1);
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.removeComposerAttachment)).toBe(1);

    await releaseMainIpc(harness, desktopIpc.removeComposerAttachment);
    await expect(window.locator(".composer-attachment")).toHaveCount(1);
    await expect(actionErrors(window).getByRole("alert")).toContainText("forced remove failure");
  } finally {
    await harness.close();
  }
});

test("dropped attachments show progress, both drops run, and a failure shows under the composer", async () => {
  test.setTimeout(90_000);
  const { harness, window, workspacePath } = await launchThread("composer-drops");
  try {
    const first = join(workspacePath, "a.png");
    const second = join(workspacePath, "b.png");
    await writeTinyPng(first);
    await writeTinyPng(second);
    await hold(harness, desktopIpc.addComposerAttachments, "forced add failure");

    const drop = (path: string, name: string) =>
      msToShow(
        window,
        "drop",
        { selector: `[aria-label="Remove ${name}"]`, text: "", shown: true },
        () => dropFilesOnComposer(window, [path], "composer-surface"),
      );
    expect(await drop(first, "a.png")).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.addComposerAttachments, 1);
    expect(await drop(second, "b.png")).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.addComposerAttachments, 2);
    expect(await readMainIpcCalls(harness, desktopIpc.addComposerAttachments)).toBe(2);

    await expect(window.getByRole("button", { name: "Attach files" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(actionStatus(window, /^Adding attachments/)).toBeVisible();

    await releaseMainIpc(harness, desktopIpc.addComposerAttachments);
    await expect(actionErrors(window).getByRole("alert")).toContainText("forced add failure");
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
    await expect(actionStatus(window, /^Adding attachments/)).toHaveCount(0);
    expect(await readMainIpcCalls(harness, desktopIpc.addComposerAttachments)).toBe(2);
  } finally {
    await harness.close();
  }
});

test("a drop read across a thread switch shows its feedback on the thread that gets it", async () => {
  test.setTimeout(90_000);
  const { harness, window, workspacePath } = await launchThread("composer-drop-switch");
  try {
    const pngPath = join(workspacePath, "switch.png");
    await writeTinyPng(pngPath);
    await createNamedThread(window, "Other thread");
    await clickSession(window, "Composer actions");

    await window.evaluate(() => {
      const holder = globalThis as unknown as { __heldReads: number; __releaseReads: () => void };
      const original = FileReader.prototype.readAsDataURL;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      holder.__heldReads = 0;
      holder.__releaseReads = release;
      FileReader.prototype.readAsDataURL = function (this: FileReader, blob: Blob) {
        holder.__heldReads += 1;
        gate.then(
          () => original.call(this, blob),
          () => undefined,
        );
      };
    });
    await hold(harness, desktopIpc.addComposerAttachments, "forced add failure");
    await dropFilesOnComposer(window, [pngPath], "composer-surface");
    await expect
      .poll(() =>
        window.evaluate(() => (globalThis as unknown as { __heldReads: number }).__heldReads),
      )
      .toBe(1);

    await clickSession(window, "Other thread");
    await expect(window.locator(".chat-header__title")).toHaveText("Other thread");
    await window.evaluate(() =>
      (globalThis as unknown as { __releaseReads: () => void }).__releaseReads(),
    );
    await waitForMainIpcCalls(harness, desktopIpc.addComposerAttachments, 1);
    await expect(window.getByRole("button", { name: "Attach files" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(actionStatus(window, /^Adding attachments/)).toBeVisible();

    await releaseMainIpc(harness, desktopIpc.addComposerAttachments);
    await expect(actionErrors(window).getByRole("alert")).toContainText("forced add failure");
    await clickSession(window, "Composer actions");
    await expect(window.locator(".chat-header__title")).toHaveText("Composer actions");
    await expect(actionErrors(window)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

async function emitRunningWithQueue(
  harness: DesktopHarness,
  window: Page,
  texts: readonly string[],
): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  const session = workspace?.sessions.find((entry) => entry.id === state.selectedSessionId);
  if (!workspace || !session) throw new Error("Expected a selected session");
  const ref: SessionRef = { workspaceId: workspace.id, sessionId: session.id };
  const timestamp = new Date().toISOString();
  const queuedMessages: SessionQueuedMessage[] = texts.map((text, index) => ({
    id: `queued-${index + 1}`,
    mode: "followUp",
    text,
    attachments: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
  await emitTestSessionEvent(harness, {
    type: "sessionUpdated",
    sessionRef: ref,
    timestamp,
    runId: "composer-actions-run",
    snapshot: {
      ref,
      workspace: { workspaceId: workspace.id, path: workspace.path, displayName: workspace.name },
      title: session.title,
      status: "running",
      updatedAt: timestamp,
      preview: "Working...",
      runningRunId: "composer-actions-run",
      queuedMessages,
    },
  });
  await expect(window.getByTestId("queued-composer-message")).toHaveCount(texts.length);
}

test("failed queued actions show progress and the error on their row", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchThread("composer-queued-actions");
  try {
    await emitRunningWithQueue(harness, window, ["queued one", "queued two", "queued three"]);
    const rows = window.getByTestId("queued-composer-message");
    const row = (text: string) => rows.filter({ hasText: text });
    const bar = window.getByTestId("queued-composer-editing");
    const channels = [
      [desktopIpc.removeQueuedComposerMessage, "forced delete failure"],
      [desktopIpc.steerQueuedComposerMessage, "forced steer failure"],
      [desktopIpc.editQueuedComposerMessage, "forced edit failure"],
    ] as const;
    for (const [channel, failure] of channels) await hold(harness, channel, failure);

    const gone = { selector: '[data-testid="queued-composer-message"]', text: "queued one" };
    const remove = row("queued one").getByRole("button", { name: /^Delete queued message/ });
    expect(
      await msToShow(window, "click", { ...gone, shown: false }, () => remove.dblclick()),
    ).toBeLessThan(150);

    const steering = { selector: ".timeline-item__send-status--steering", text: "Steering" };
    const steer = row("queued two").getByRole("button", { name: "Steer", exact: true });
    expect(
      await msToShow(window, "click", { ...steering, shown: true }, () => steer.dblclick()),
    ).toBeLessThan(150);
    await expect(row("queued two").getByTestId("send-status")).toContainText("Steering");

    const editing = { selector: '[data-testid="queued-composer-editing"]', text: "Editing" };
    const edit = row("queued three").getByRole("button", { name: "Edit", exact: true });
    expect(
      await msToShow(window, "click", { ...editing, shown: true }, () => edit.dblclick()),
    ).toBeLessThan(150);
    await expect(window.getByTestId("composer")).toHaveValue("queued three");
    await captureProof(window, "queued-pending.png");

    await ping(window);
    for (const [channel] of channels) expect(await readMainIpcCalls(harness, channel)).toBe(1);

    for (const [channel] of channels) await releaseMainIpc(harness, channel);
    await expect(rows).toHaveCount(3);
    await expect(rows).toContainText(["queued one", "queued two", "queued three"]);
    await expect(bar).toHaveCount(0);
    await expect(window.getByTestId("composer")).toHaveValue("");
    await expect(row("queued one").getByRole("alert")).toContainText("forced delete failure");
    await expect(row("queued two").getByRole("alert")).toContainText("forced steer failure");
    await expect(row("queued three").getByRole("alert")).toContainText("forced edit failure");
    await expect(row("queued two").getByTestId("send-status")).toContainText("Queued");
    await captureProof(window, "queued-errors.png");
  } finally {
    await harness.close();
  }
});

test("a failed cancel of a queued edit shows progress and the error on the editing bar", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchThread("composer-cancel-edit");
  try {
    await emitRunningWithQueue(harness, window, ["queued one"]);
    await window
      .getByTestId("queued-composer-message")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    const bar = window.getByTestId("queued-composer-editing");
    await expect(bar).toBeVisible();

    await hold(harness, desktopIpc.cancelQueuedComposerEdit, "forced cancel failure");
    const cancel = bar.getByRole("button", { name: "Cancel" });
    await cancel.dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.cancelQueuedComposerEdit, 1);
    await expect(bar).toHaveAttribute("aria-busy", "true");
    await expect(cancel).toBeDisabled();
    await expect(bar.getByRole("status", { name: /^Cancelling edit/ })).toBeVisible();
    await ping(window);
    expect(await readMainIpcCalls(harness, desktopIpc.cancelQueuedComposerEdit)).toBe(1);

    await releaseMainIpc(harness, desktopIpc.cancelQueuedComposerEdit);
    await expect(bar).toBeVisible();
    await expect(alertUnder(bar)).toContainText("forced cancel failure");
  } finally {
    await harness.close();
  }
});
