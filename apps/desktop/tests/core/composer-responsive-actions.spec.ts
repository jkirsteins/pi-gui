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
async function installControlledDriver(
  harness: DesktopHarness,
  window: Page,
  options: { readonly holdTurn?: boolean } = {},
): Promise<void> {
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
      const calls = { sends: [] as unknown[], queues: [] as unknown[] };
      (globalThis as { __testDriverCalls?: typeof calls }).__testDriverCalls = calls;
      patches.sendUserMessage = async function ([ref, message, sendOptions]: [
        SessionRef,
        { readonly text: string; readonly attachments?: readonly { readonly name?: string }[] },
        { readonly onAccepted?: () => void } | undefined,
      ]) {
        const ended = new Promise<void>((resolveSend, rejectSend) => {
          endSend = (error) => (error ? rejectSend(error) : resolveSend());
        });
        calls.sends.push({
          sessionId: ref.sessionId,
          text: message.text,
          attachments: (message.attachments ?? []).map((attachment) => attachment.name),
        });
        if (input.holdTurn) {
          await new Promise<void>(
            (start) => ((globalThis as { __startTestTurn?: () => void }).__startTestTurn = start),
          );
        }
        await emit(ref, "running");
        if (input.holdTurn) sendOptions?.onAccepted?.();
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
      patches.replaceQueuedMessages = async ([ref, messages]: [
        SessionRef,
        readonly SessionQueuedMessage[],
      ]) => {
        calls.queues.push({
          sessionId: ref.sessionId,
          messages: messages.map(({ text, mode, attachments }) => ({
            text,
            mode,
            attachments: (attachments ?? []).map((attachment) => attachment.name),
          })),
        });
      };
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
      holdTurn: options.holdTurn === true,
    },
  );
}

test("the next message goes out behind a held one", async () => {
  test.setTimeout(120_000);
  const { harness, window, workspacePath } = await launchThread("composer-held-send");
  try {
    const one = join(workspacePath, "one.png");
    const two = join(workspacePath, "two.png");
    await writeTinyPng(one);
    await writeTinyPng(two);
    await createNamedThread(window, "Other thread");
    await clickSession(window, "Composer actions");
    await installControlledDriver(harness, window, { holdTurn: true });
    const composer = window.getByTestId("composer");
    const attached = window.locator(".composer-attachment");
    const transcript = window.getByTestId("transcript");
    const calls = () =>
      harness.electronApp.evaluate(
        () =>
          (
            globalThis as {
              __testDriverCalls?: {
                sends: { sessionId: string; text: string; attachments: string[] }[];
                queues: {
                  sessionId: string;
                  messages: { text: string; mode: string; attachments: string[] }[];
                }[];
              };
            }
          ).__testDriverCalls!,
      );

    await dropFilesOnComposer(window, [one], "composer-surface");
    await expect(attached).toHaveCount(1);
    await composer.fill("first message");
    await sendButton(window).dblclick();
    await expect.poll(async () => (await calls()).sends.length).toBe(1);
    expect((await calls()).sends[0]).toMatchObject({
      text: "first message",
      attachments: ["one.png"],
    });
    await expect(actionStatus(window, /^Sending/)).toBeVisible();

    await dropFilesOnComposer(window, [two], "composer-surface");
    await expect(window.getByRole("button", { name: "Remove two.png" })).toBeVisible();
    await composer.fill("second message");
    await window.evaluate(() => {
      const record: { key?: number; row?: number } = {};
      (globalThis as { __sendTimes?: typeof record }).__sendTimes = record;
      document.addEventListener("keydown", () => (record.key = performance.now()), {
        capture: true,
        once: true,
      });
      new MutationObserver(() => {
        const row = [...document.querySelectorAll(".timeline-item--user")].find((item) =>
          item.textContent?.includes("second message"),
        );
        if (row?.textContent?.includes("Sending")) record.row ??= performance.now();
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await composer.press("Enter");
    const rows = window.locator(".timeline-item--user").filter({ hasText: "second message" });
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Sending");
    await expect(composer).toHaveValue("");
    await expect(attached).toHaveCount(0);
    const times = await window.evaluate(
      () => (globalThis as { __sendTimes?: { key: number; row: number } }).__sendTimes!,
    );
    expect(times.row - times.key).toBeLessThanOrEqual(150);
    await captureProof(window, "composer-two-sending.png");

    await composer.fill("/tree ");
    await composer.press("Enter");
    await expect(window.getByTestId("tree-modal")).toBeVisible();
    await window.keyboard.press("Escape");
    await expect(window.getByTestId("tree-modal")).toHaveCount(0);

    await composer.fill("typed since");
    await clickSession(window, "Other thread");
    await expect(window.locator(".chat-header__title")).toHaveText("Other thread");
    expect((await calls()).sends).toHaveLength(1);
    expect((await calls()).queues).toHaveLength(0);
    await harness.electronApp.evaluate(() =>
      (globalThis as { __startTestTurn?: () => void }).__startTestTurn?.(),
    );
    await expect.poll(async () => (await calls()).queues.length).toBe(1);
    const { sends, queues } = await calls();
    expect(sends).toHaveLength(1);
    expect(queues[0]).toEqual({
      sessionId: sends[0]!.sessionId,
      messages: [{ text: "second message", mode: "followUp", attachments: ["two.png"] }],
    });
    await expect(transcript).not.toContainText("second message");
    await clickSession(window, "Composer actions");
    await expect(composer).toHaveValue("typed since");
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
    await remove.dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.removeComposerAttachment, 1);
    await expect(remove).toBeDisabled();
    await expect(remove).toHaveAttribute("aria-busy", "true");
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

    await dropFilesOnComposer(window, [first], "composer-surface");
    await waitForMainIpcCalls(harness, desktopIpc.addComposerAttachments, 1);
    await dropFilesOnComposer(window, [second], "composer-surface");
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
    const cases = [
      {
        index: 0,
        channel: desktopIpc.removeQueuedComposerMessage,
        failure: "forced delete failure",
        status: /^Deleting/,
        button: (row: Locator) => row.getByRole("button", { name: /^Delete queued message/ }),
      },
      {
        index: 1,
        channel: desktopIpc.steerQueuedComposerMessage,
        failure: "forced steer failure",
        status: /^Steering/,
        button: (row: Locator) => row.getByRole("button", { name: "Steer", exact: true }),
      },
      {
        index: 2,
        channel: desktopIpc.editQueuedComposerMessage,
        failure: "forced edit failure",
        status: /^Editing/,
        button: (row: Locator) => row.getByRole("button", { name: "Edit", exact: true }),
      },
    ];

    for (const { index, channel, failure, status, button } of cases) {
      await hold(harness, channel, failure);
      const row = rows.nth(index);
      await button(row).dblclick();
      await waitForMainIpcCalls(harness, channel, 1);

      await expect(row).toHaveAttribute("aria-busy", "true");
      await expect(button(row)).toBeDisabled();
      await expect(row.getByRole("status", { name: status })).toBeVisible();
      for (const other of [0, 1, 2].filter((position) => position !== index)) {
        await expect(rows.nth(other)).not.toHaveAttribute("aria-busy", "true");
      }
      await captureProof(window, `queued-${index + 1}-pending.png`);
      await ping(window);
      expect(await readMainIpcCalls(harness, channel)).toBe(1);

      await releaseMainIpc(harness, channel);
      await expect(rows).toHaveCount(3);
      await expect(window.getByTestId("queued-composer-editing")).toHaveCount(0);
      await expect(alertUnder(row)).toContainText(failure);
    }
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
