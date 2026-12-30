import { expect, test } from "@playwright/test";
import {
  clickSession,
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  refuseSends,
  releaseMainIpc,
  selectSession,
  slowMainIpc,
  waitForMainIpcCalls,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";
import { desktopIpc } from "../../contracts/ipc";

interface TestDraftWriteControl {
  readonly drafts: string[];
  releaseFirstWrite(): void;
}

test("ignores stale persisted draft acknowledgements while typing", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-draft-sync");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Composer draft sync");

    const composer = window.getByTestId("composer");
    const expectedDraft = "forced-race-abcdef";
    const staleDraft = `${expectedDraft}x`;

    await composer.fill(staleDraft);
    await composer.press("Backspace");
    await expect(composer).toHaveValue(expectedDraft);

    const [, sampledValues] = await Promise.all([
      window.evaluate(
        async ({ stale }) => {
          await new Promise<void>((resolve) => globalThis.window.setTimeout(resolve, 50));
          const app = globalThis.window.piApp;
          if (!app) throw new Error("piApp IPC bridge is unavailable");
          const { selectedWorkspaceId, selectedSessionId } = await app.getState();
          if (!selectedWorkspaceId || !selectedSessionId) throw new Error("No selected session");
          await app.updateComposerDraft(stale, {
            workspaceId: selectedWorkspaceId,
            sessionId: selectedSessionId,
          });
        },
        { stale: staleDraft },
      ),
      window.evaluate(async () => {
        const composer = document.querySelector<HTMLTextAreaElement>("[data-testid='composer']");
        if (!composer) {
          throw new Error("Composer textarea was unavailable");
        }

        const values: string[] = [];
        const started = performance.now();
        while (performance.now() - started < 900) {
          values.push(composer.value);
          await new Promise((resolve) => globalThis.window.setTimeout(resolve, 20));
        }
        return values;
      }),
    ]);

    expect(sampledValues).not.toContain(staleDraft);
    await expect(composer).toHaveValue(expectedDraft);
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe(expectedDraft);
  } finally {
    await harness.close();
  }
});

test("adopts a persisted draft when no local edit is pending", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-draft-clean-sync");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Clean composer draft sync");

    const persistedDraft = "persisted outside the local debounce";
    await window.evaluate(async (draft) => {
      const app = globalThis.window.piApp;
      if (!app) {
        throw new Error("piApp IPC bridge is unavailable");
      }
      const { selectedWorkspaceId, selectedSessionId } = await app.getState();
      if (!selectedWorkspaceId || !selectedSessionId) throw new Error("No selected session");
      await app.updateComposerDraft(draft, {
        workspaceId: selectedWorkspaceId,
        sessionId: selectedSessionId,
      });
    }, persistedDraft);

    const composer = window.getByTestId("composer");
    await expect(composer).toHaveValue(persistedDraft);
    await window.waitForTimeout(600);
    await expect(composer).toHaveValue(persistedDraft);
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe(persistedDraft);
  } finally {
    await harness.close();
  }
});

test("does not resurrect a cleared draft while an older write is in flight", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-draft-in-flight-clear");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "In-flight composer clear");
    await harness.electronApp.evaluate(({ ipcMain }, channel) => {
      type InvokeHandler = (...args: unknown[]) => unknown;
      const invokeHandlers = (
        ipcMain as typeof ipcMain & { readonly _invokeHandlers?: Map<string, InvokeHandler> }
      )._invokeHandlers;
      const originalHandler = invokeHandlers?.get(channel);
      if (!originalHandler) {
        throw new Error(`No IPC handler registered for ${channel}`);
      }

      let releaseFirstWrite = () => {};
      const firstWriteGate = new Promise<void>((resolve) => {
        releaseFirstWrite = resolve;
      });
      const control: TestDraftWriteControl = {
        drafts: [],
        releaseFirstWrite,
      };
      (
        globalThis as typeof globalThis & {
          __PI_TEST_COMPOSER_DRAFT_WRITE_CONTROL?: TestDraftWriteControl;
        }
      ).__PI_TEST_COMPOSER_DRAFT_WRITE_CONTROL = control;

      ipcMain.removeHandler(channel);
      ipcMain.handle(channel, async (...args) => {
        const draft: unknown = args[1];
        if (typeof draft !== "string") {
          throw new Error("Composer draft IPC argument was not a string");
        }
        control.drafts.push(draft);
        if (control.drafts.length === 1) {
          await firstWriteGate;
        }
        return originalHandler(...args);
      });
    }, desktopIpc.updateComposerDraft);
    const readDraftWrites = () =>
      harness.electronApp.evaluate(() => {
        const control = (
          globalThis as typeof globalThis & {
            __PI_TEST_COMPOSER_DRAFT_WRITE_CONTROL?: TestDraftWriteControl;
          }
        ).__PI_TEST_COMPOSER_DRAFT_WRITE_CONTROL;
        return control?.drafts ?? [];
      });

    const composer = window.getByTestId("composer");
    await composer.fill("obsolete in-flight draft");
    await expect.poll(readDraftWrites).toEqual(["obsolete in-flight draft"]);

    await composer.fill("");
    await expect.poll(readDraftWrites).toEqual(["obsolete in-flight draft", ""]);

    await harness.electronApp.evaluate(() => {
      const control = (
        globalThis as typeof globalThis & {
          __PI_TEST_COMPOSER_DRAFT_WRITE_CONTROL?: TestDraftWriteControl;
        }
      ).__PI_TEST_COMPOSER_DRAFT_WRITE_CONTROL;
      if (!control) {
        throw new Error("Delayed composer draft write was not pending");
      }
      control.releaseFirstWrite();
    });

    await expect.poll(readDraftWrites).toEqual(["obsolete in-flight draft", "", ""]);
    await expect(composer).toHaveValue("");
    await expect.poll(async () => (await getDesktopState(window)).composerDraft).toBe("");
  } finally {
    await harness.close();
  }
});

test("preserves a composer draft across a fast session switch", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-draft-fast-switch");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Draft Thread A");
    await createNamedThread(window, "Draft Thread B");

    await selectSession(window, "Draft Thread A");
    const composer = window.getByTestId("composer");
    const draft = "fast-switch-draft-xyz";
    await composer.fill(draft);
    await expect(composer).toHaveValue(draft);

    // Switch away immediately, before the 350ms persist debounce fires: the pending write must be
    // flushed onto Thread A rather than cancelled.
    await clickSession(window, "Draft Thread B");
    await expect(window.locator(".chat-header__title")).toHaveText("Draft Thread B");

    await selectSession(window, "Draft Thread A");
    await expect(composer).toHaveValue(draft);
    await expect.poll(async () => (await getDesktopState(window)).composerDraft).toBe(draft);
  } finally {
    await harness.close();
  }
});

test("applies explicit editor text replacements from the session host", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-editor-text-sync");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Editor text sync");

    const composer = window.getByTestId("composer");
    await composer.fill("local draft");
    await expect(composer).toHaveValue("local draft");

    const state = await getDesktopState(window);
    await emitTestSessionEvent(harness, {
      type: "hostUiRequest",
      sessionRef: {
        workspaceId: state.selectedWorkspaceId,
        sessionId: state.selectedSessionId,
      },
      timestamp: new Date().toISOString(),
      request: {
        kind: "editorText",
        requestId: "editor-text-sync",
        text: "remote replacement",
      },
    });

    await expect(composer).toHaveValue("remote replacement");
  } finally {
    await harness.close();
  }
});

for (const operation of ["draft", "command"] as const) {
  test(`keeps a queued ${operation} targeted at the session displayed at dispatch`, async () => {
    test.setTimeout(60_000);
    const userDataDir = await makeUserDataDir();
    const workspacePath = await makeWorkspace(`composer-target-${operation}`);
    const harness = await launchDesktop(userDataDir, {
      initialWorkspaces: [workspacePath],
      testMode: "background",
    });

    try {
      const window = await harness.firstWindow();
      await createNamedThread(window, "Target Alpha");
      await createNamedThread(window, "Target Bravo");
      await window.getByTestId("composer").fill("Bravo stays intact");
      await expect
        .poll(async () => (await getDesktopState(window)).composerDraft)
        .toBe("Bravo stays intact");
      await selectSession(window, "Target Alpha");
      const state = await getDesktopState(window);
      const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
      const bravo = workspace?.sessions.find((entry) => entry.title === "Target Bravo");
      if (!workspace || !bravo) throw new Error("Expected both target sessions");

      // Deliver both handlers in one main-process turn so navigation queues ahead
      // of the command while Alpha is still displayed. UI input cannot reliably
      // force this ordering; all outcomes are then checked through the real UI.
      await harness.electronApp.evaluate(
        async ({ ipcMain, BrowserWindow }, payload) => {
          type InvokeHandler = (...args: unknown[]) => unknown;
          const handlers = (
            ipcMain as typeof ipcMain & { readonly _invokeHandlers?: Map<string, InvokeHandler> }
          )._invokeHandlers;
          const select = handlers?.get(payload.selectChannel);
          const act = handlers?.get(payload.actionChannel);
          const sender = BrowserWindow.getAllWindows()[0]?.webContents;
          if (!select || !act || !sender) throw new Error("Expected desktop IPC handlers");
          const event = { sender };
          const selection = select(event, payload.target);
          // A draft write names the task it was typed in; a command uses the window's view.
          const action =
            payload.draftTarget === undefined
              ? act(event, payload.text)
              : act(event, payload.text, payload.draftTarget);
          await Promise.all([selection, action]);
        },
        {
          selectChannel: desktopIpc.selectSession,
          actionChannel:
            operation === "draft" ? desktopIpc.updateComposerDraft : desktopIpc.submitComposer,
          target: { workspaceId: workspace.id, sessionId: bravo.id },
          draftTarget:
            operation === "draft"
              ? { workspaceId: workspace.id, sessionId: state.selectedSessionId }
              : undefined,
          text: operation === "draft" ? "Alpha owns this queued draft" : "/status",
        },
      );

      await expect(window.locator(".chat-header__title")).toHaveText("Target Bravo");
      await expect(window.getByTestId("composer")).toHaveValue("Bravo stays intact");
      await expect(window.getByTestId("transcript")).not.toContainText(
        /Model |No session overrides set/,
      );
      await selectSession(window, "Target Alpha");
      if (operation === "draft") {
        await expect(window.getByTestId("composer")).toHaveValue("Alpha owns this queued draft");
      } else {
        await expect(window.getByTestId("transcript")).toContainText(
          /Model |No session overrides set/,
        );
        await expect(window.getByTestId("composer")).toHaveValue("");
      }
    } finally {
      await harness.close();
    }
  });
}

test("Cmd/Ctrl+number keeps a draft typed just before switching on its own thread", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("composer-draft-number-switch")],
    testMode: "background",
  });
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  try {
    const window = await harness.firstWindow();
    const title = window.locator(".chat-header__title");
    const composer = window.getByTestId("composer");
    await createNamedThread(window, "Number Alpha");
    await createNamedThread(window, "Number Bravo");
    // Newest first: 1 opens Bravo, 2 opens Alpha.
    await composer.click();
    await composer.pressSequentially("typed right before switching");
    await window.keyboard.press(`${modifier}+2`);
    await expect(title).toHaveText("Number Alpha");
    await expect(composer).toHaveValue("");
    await window.keyboard.press(`${modifier}+1`);
    await expect(title).toHaveText("Number Bravo");
    await expect(composer).toHaveValue("typed right before switching");
  } finally {
    await harness.close();
  }
});

test("a slow send that fails keeps its text and its error", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("composer-slow-failed-send");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  type SendControl = { events: string[]; release: () => void };
  const readEvents = () =>
    harness.electronApp.evaluate(
      () =>
        (globalThis as typeof globalThis & { __PI_TEST_SEND_CONTROL?: SendControl })
          .__PI_TEST_SEND_CONTROL?.events ?? [],
    );

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Slow failed send");
    await harness.electronApp.evaluate(
      ({ ipcMain }, channels) => {
        type InvokeHandler = (...args: unknown[]) => unknown;
        const handlers = (
          ipcMain as typeof ipcMain & { readonly _invokeHandlers?: Map<string, InvokeHandler> }
        )._invokeHandlers;
        let release = () => {};
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        const control: SendControl = { events: [], release };
        (
          globalThis as typeof globalThis & { __PI_TEST_SEND_CONTROL?: SendControl }
        ).__PI_TEST_SEND_CONTROL = control;
        const submit = handlers?.get(channels.submit);
        const draft = handlers?.get(channels.draft);
        if (!submit || !draft) throw new Error("Expected composer IPC handlers");
        ipcMain.removeHandler(channels.submit);
        ipcMain.handle(channels.submit, async (...args) => {
          const result = await submit(...args);
          control.events.push("submit:handled");
          // Main answers no sooner than one second after it handled the send.
          await Promise.all([released, new Promise((resolve) => setTimeout(resolve, 1000))]);
          control.events.push("submit:replied");
          return result;
        });
        ipcMain.removeHandler(channels.draft);
        ipcMain.handle(channels.draft, (...args) => {
          control.events.push(`draft:${String(args[1])}`);
          return draft(...args);
        });
      },
      { submit: desktopIpc.submitComposer, draft: desktopIpc.updateComposerDraft },
    );

    const composer = window.getByTestId("composer");
    await composer.fill("/name");
    await expect.poll(async () => (await getDesktopState(window)).composerDraft).toBe("/name");
    await window.getByTestId("send").click();
    await expect.poll(readEvents).toContain("submit:handled");
    // A 400 ms renderer timer fires after the composer's 350 ms draft-save timer that the click
    // could have started, and the ping reaches main after any save that timer sent.
    await window.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
    await window.evaluate(() => globalThis.window.piApp?.ping());
    const afterSubmit = (await readEvents()).slice((await readEvents()).indexOf("submit:handled"));
    expect(afterSubmit).not.toContain("draft:");

    await harness.electronApp.evaluate(() =>
      (
        globalThis as typeof globalThis & { __PI_TEST_SEND_CONTROL?: SendControl }
      ).__PI_TEST_SEND_CONTROL?.release(),
    );
    await expect.poll(readEvents).toContain("submit:replied");
    await expect(composer).toHaveValue("/name");
    await expect(window.getByTestId("composer-action-errors")).toContainText(
      "Add a thread title after /name.",
    );
    expect((await getDesktopState(window)).composerDraft).toBe("/name");
    await window.evaluate(() => globalThis.window.piApp?.ping());
    expect(await readEvents()).not.toContain("draft:");
  } finally {
    await harness.close();
  }
});

test("a draft save sent before a send does not bring the sent text back", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const model = await startScriptedOpenAiServer(() => ({ text: "Reply done" }));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("composer-late-draft")],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Late draft");
    const channel = desktopIpc.updateComposerDraft;
    await slowMainIpc(harness, { channels: [channel], hold: true });
    const composer = window.getByTestId("composer");
    await composer.fill("sent text");
    await waitForMainIpcCalls(harness, channel, 1);
    await window.getByTestId("send").click();
    await expect(window.getByTestId("transcript")).toContainText("Reply done");

    await releaseMainIpc(harness, channel);
    // A window action queued after the released save runs only once that save has run.
    await window.evaluate(async () => {
      const app = globalThis.window.piApp!;
      await app.setThreadGrouping((await app.getState()).threadGrouping);
    });
    expect((await getDesktopState(window)).composerDraft).toBe("");
    await expect(composer).toHaveValue("");

    await composer.fill("typed after the send");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("typed after the send");
  } finally {
    await harness.close();
    await model.close();
  }
});

test("a failed send keeps its text when its earlier draft save is still on the way", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("composer-failed-held-draft")],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Failed send with held draft");
    await refuseSends(harness, "No API key");
    const channel = desktopIpc.updateComposerDraft;
    await slowMainIpc(harness, { channels: [channel], hold: true });
    const composer = window.getByTestId("composer");
    await composer.fill("kept text");
    await waitForMainIpcCalls(harness, channel, 1);
    await window.getByTestId("send").click();
    const row = window.locator(".timeline-item--user", { hasText: "kept text" });
    const status = window.getByTestId("send-status");
    await expect(status).toContainText("Failed to send");
    await releaseMainIpc(harness, channel);
    // A window action queued after the released save runs only once that save has run.
    await window.evaluate(async () => {
      const app = globalThis.window.piApp!;
      await app.setThreadGrouping((await app.getState()).threadGrouping);
    });
    expect((await getDesktopState(window)).composerDraft).toBe("");
    await expect(composer).toHaveValue("");
    await expect(row).toHaveCount(1);
    await expect(status).toContainText("No API key");
  } finally {
    await harness.close();
  }
});

test("an emoji inserted as two halves stays whole", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("composer-split-emoji")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Split emoji");
    const composer = window.getByTestId("composer");
    await composer.fill("hi ");
    await composer.evaluate(async (element: HTMLTextAreaElement) => {
      element.focus();
      for (const half of ["\ud83d", "\ude00"]) {
        document.execCommand("insertText", false, half);
        await new Promise((resolve) => globalThis.window.setTimeout(resolve, 0));
      }
    });

    await expect(composer).toHaveValue("hi \u{1f600}");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("hi \u{1f600}");
  } finally {
    await harness.close();
  }
});
