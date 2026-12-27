import { EventEmitter } from "node:events";
import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import type { WindowStateOwner } from "../../electron/windows/window-owner";

// The owner asks Electron which window has the focus; plain Node has no BrowserWindow.
const nodeModule = require("node:module") as {
  _load: (request: string, ...rest: unknown[]) => unknown;
};
const load = nodeModule._load;
nodeModule._load = function (this: unknown, request: string, ...rest: unknown[]) {
  if (request === "electron") return { BrowserWindow: { getFocusedWindow: () => null } };
  return load.call(this, request, ...rest);
};
// Another spec of this worker may have loaded the module already, against the real electron package.
delete require.cache[require.resolve("../../electron/windows/window-owner")];
const { WindowOwner } =
  require("../../electron/windows/window-owner") as typeof import("../../electron/windows/window-owner");
nodeModule._load = load;

const stateFor = (thread: string): DesktopAppState => ({
  ...createEmptyDesktopAppState(),
  selectedSessionId: thread,
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

function rig() {
  let mainThread = "";
  let activations = 0;
  const stateOwner: WindowStateOwner = {
    snapshot: () => stateFor(mainThread),
    applyView: (view) => stateFor(view.selectedSessionId ?? ""),
    projectStateForView: (view, _viewer, state) => ({ ...state, ...view }),
    getState: async () => stateFor(mainThread),
    getStateForView: async () => stateFor(mainThread),
    getSelectedTranscriptForView: async () => null,
    subscribe: () => () => undefined,
    subscribeToSelectedTranscript: () => () => undefined,
    subscribeToExtensionUi: () => () => undefined,
    emit: () => undefined,
    handleWindowActivation: () => {
      activations += 1;
    },
  };
  const owner = new WindowOwner(stateOwner);
  const makeWindow = (id: number) => {
    const webContents = Object.assign(new EventEmitter(), {
      id,
      isDestroyed: () => false,
      isCrashed: () => false,
      getURL: () => "file:///index.html",
      send: () => undefined,
    });
    const window = Object.assign(new EventEmitter(), {
      webContents,
      isDestroyed: () => false,
      isFocused: () => true,
      isMinimized: () => false,
      isVisible: () => true,
    });
    owner.add(window as never);
    return window as never;
  };
  return {
    owner,
    makeWindow,
    thread: () => mainThread,
    setThread: (thread: string) => {
      mainThread = thread;
    },
    activations: () => activations,
  };
}

test("overlapping selections of one window run in click order and the last one wins", async () => {
  const r = rig();
  const window = r.makeWindow(1);
  const starts: string[] = [];
  const bravoGate = gate();
  const select = (name: string, wait?: Promise<void>) => () =>
    (async () => {
      starts.push(name);
      await wait;
      r.setThread(name);
      return stateFor(name);
    })();

  const bravo = r.owner.runSelectionAction(window, select("Bravo", bravoGate.opened));
  const charlie = r.owner.runSelectionAction(window, select("Charlie"));
  await tick();
  expect(starts).toEqual(["Bravo"]);
  bravoGate.open();
  await Promise.all([bravo, charlie]);
  expect(starts).toEqual(["Bravo", "Charlie"]);
  expect(r.thread()).toBe("Charlie");
});

test("a selection leaves no action owner behind when a queued action starts during it", async () => {
  const r = rig();
  const first = r.makeWindow(1);
  const second = r.makeWindow(2);
  const selectionGate = gate();
  const actionGate = gate();

  const selection = r.owner.runSelectionAction(first, async () => {
    await selectionGate.opened;
    return stateFor("Bravo");
  });
  const queued = r.owner.runStateAction(first, async () => {
    await actionGate.opened;
    return stateFor("Bravo");
  });
  await tick();
  selectionGate.open();
  await selection;
  actionGate.open();
  await queued;

  const before = r.activations();
  r.owner.activate(second);
  expect(r.activations()).toBe(before + 1);
});

test("a selection waits while another window's action runs", async () => {
  const r = rig();
  const first = r.makeWindow(1);
  const second = r.makeWindow(2);
  const actionGate = gate();
  const starts: string[] = [];

  const action = r.owner.runStateAction(second, async () => {
    starts.push("action");
    await actionGate.opened;
    return stateFor("X");
  });
  await tick();
  const selection = r.owner.runSelectionAction(first, async () => {
    starts.push("selection");
    return stateFor("Bravo");
  });
  await tick();
  expect(starts).toEqual(["action"]);
  actionGate.open();
  await Promise.all([action, selection]);
  expect(starts).toEqual(["action", "selection"]);
});

test("another window's queued action waits for a selection with no action running", async () => {
  const r = rig();
  const first = r.makeWindow(1);
  const second = r.makeWindow(2);
  const selectionGate = gate();
  const starts: string[] = [];

  const selection = r.owner.runSelectionAction(first, async () => {
    starts.push("selection");
    await selectionGate.opened;
    starts.push("selection ends");
    r.setThread("Bravo");
    return stateFor("Bravo");
  });
  await tick();
  const action = r.owner.runStateAction(second, async () => {
    starts.push("action");
    return stateFor("X");
  });
  await tick();
  expect(starts).toEqual(["selection"]);
  selectionGate.open();
  await Promise.all([selection, action]);
  expect(starts).toEqual(["selection", "selection ends", "action"]);
  expect(r.owner.viewForWindow(second).selectedSessionId).not.toBe("Bravo");
});
