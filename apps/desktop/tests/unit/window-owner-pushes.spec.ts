import { EventEmitter } from "node:events";
import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { withActionErrorScope } from "../../electron/application/action-error-scope";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { WindowOwner, type WindowStateOwner } from "../../electron/windows/window-owner";

const makeState = (revision: number): DesktopAppState => ({
  ...createEmptyDesktopAppState(),
  revision,
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("a crash drops the waiting push so the reloaded page gets a full push first", async () => {
  let crashed = false;
  const kinds: string[] = [];
  const webContents = Object.assign(new EventEmitter(), {
    id: 1,
    isDestroyed: () => false,
    isCrashed: () => crashed,
    getURL: () => "file:///index.html",
    send: (channel: string, push: { kind: string }) => {
      if (channel === "pi-gui:state-changed") kinds.push(push.kind);
    },
  });
  const window = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    isFocused: () => true,
    isMinimized: () => false,
    isVisible: () => true,
  });
  let snapshot = makeState(9);
  let listener: ((state: DesktopAppState) => void) | undefined;
  const stateOwner: WindowStateOwner = {
    snapshot: () => snapshot,
    applyView: () => snapshot,
    projectStateForView: (view, _viewer, state) => ({ ...state, ...view }),
    getState: async () => snapshot,
    getStateForView: async () => snapshot,
    getSelectedTranscriptForView: async () => null,
    subscribe: (next) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    },
    subscribeToSelectedTranscript: () => () => undefined,
    subscribeToExtensionUi: () => () => undefined,
    emit: () => undefined,
    handleWindowActivation: () => undefined,
  };
  const emitState = (state: DesktopAppState) => {
    snapshot = state;
    listener?.(state);
  };
  const owner = new WindowOwner(stateOwner);
  owner.add(window as never);

  emitState(makeState(9));
  emitState(makeState(10));
  crashed = true;
  webContents.emit("render-process-gone");
  crashed = false;
  await wait(100);
  webContents.emit("did-finish-load");
  await wait(100);

  expect(kinds).toEqual(["full", "full"]);
  owner.remove(window as never);
});

test("a failed send's reason is on the sender's answer and in no pushed state", async () => {
  const sent: unknown[] = [];
  const webContents = Object.assign(new EventEmitter(), {
    id: 1,
    isDestroyed: () => false,
    isCrashed: () => false,
    getURL: () => "file:///index.html",
    send: (_channel: string, push: unknown) => sent.push(push),
  });
  const window = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    isFocused: () => true,
    isMinimized: () => false,
    isVisible: () => true,
  });
  let revision = 1;
  const stateOwner: WindowStateOwner = {
    snapshot: () => makeState(revision),
    applyView: () => makeState(revision),
    projectStateForView: (view, _viewer, state) => ({ ...state, ...view }),
    getState: async () => makeState(revision),
    getStateForView: async () => makeState(revision),
    getSelectedTranscriptForView: async () => null,
    subscribe: () => () => undefined,
    subscribeToSelectedTranscript: () => () => undefined,
    subscribeToExtensionUi: () => () => undefined,
    emit: () => undefined,
    handleWindowActivation: () => undefined,
  };
  // The real submit, in a window whose thread is gone: it refuses the send with a reason.
  const conversation = createConversationOwner({
    initialize: async () => undefined,
    conversationState: { composerAttachmentsBySession: new Map() },
    sessionFromState: () => undefined,
    getQueuedComposerEditState: () => undefined,
    withError: async () => makeState((revision += 1)),
  } as never);
  const submit = () =>
    conversation.submitComposer({ workspaceId: "ws", sessionId: "gone" }, "hello", {});
  const owner = new WindowOwner(stateOwner);
  owner.add(window as never);
  // Electron's own focused-window lookup, which a test without Electron does not have.
  owner.foreground = () => null;
  webContents.emit("did-finish-load");
  await wait(100);

  for (const run of [
    () => owner.runImmediateStateAction(window as never, submit),
    () => owner.runStateAction(window as never, submit),
  ]) {
    const answer = await withActionErrorScope(run);
    await wait(100);
    expect(answer.sendError).toContain("before sending a message");
  }
  expect(sent.length).toBeGreaterThan(1);
  expect(JSON.stringify(sent)).not.toContain("sendError");
  owner.remove(window as never);
});
