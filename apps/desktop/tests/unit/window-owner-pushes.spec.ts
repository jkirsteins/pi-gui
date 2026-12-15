import { EventEmitter } from "node:events";
import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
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
