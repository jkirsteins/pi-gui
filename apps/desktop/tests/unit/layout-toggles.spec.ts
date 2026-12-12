import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { SIDEBAR_COLLAPSED_KEY } from "../../src/app/actions/action-keys";
import { createActionTracker, type ActionTimers } from "../../src/app/actions/action-tracker";
import {
  sidebarCollapsedRequest,
  workspaceCollapsedRequest,
} from "../../src/app/actions/layout-toggles";
import { createStateActionRunner } from "../../src/app/actions/use-desktop-actions";
import {
  initialDesktopHydrationModel,
  overlaidSnapshot,
  reduceDesktopHydration,
  type DesktopHydrationEvent,
  type OptimisticPatch,
} from "../../src/app/desktop-app-state";

const noTimers: ActionTimers = { set: () => 0, clear: () => undefined };

function stateAt(
  revision: number,
  sidebarCollapsed: boolean,
  collapsedWorkspaceIds: string[] = [],
): DesktopAppState {
  return { ...createEmptyDesktopAppState(), revision, sidebarCollapsed, collapsedWorkspaceIds };
}

function harness() {
  let model = initialDesktopHydrationModel();
  const apply = (event: DesktopHydrationEvent) => {
    model = reduceDesktopHydration(model, event);
  };
  apply({ type: "state-pushed", push: { kind: "full", seq: 1, state: stateAt(1, false) } });
  let nextId = 1;
  const tracker = createActionTracker({ timers: noTimers });
  const runStateAction = createStateActionRunner(
    {
      setSnapshot: (update) => {
        const next = typeof update === "function" ? update(model.liveSnapshot) : update;
        apply({ type: "state-patched", snapshot: next });
      },
      addOptimistic: (patch: OptimisticPatch) => {
        const id = nextId++;
        apply({ type: "optimistic-added", id, patch });
        return id;
      },
      settleOptimistic: (id, state) => apply({ type: "action-settled", id, state }),
    },
    tracker,
  );
  const sidebarRequests: Array<{ value: boolean; resolve: (state: DesktopAppState) => void }> = [];
  const folderRequests: Array<{ value: boolean; resolve: (state: DesktopAppState) => void }> = [];
  const shown = () => {
    const state = overlaidSnapshot(model);
    if (!state) throw new Error("no state");
    return state;
  };
  return {
    sidebarRequests,
    folderRequests,
    shown,
    tracker,
    optimisticCount: () => model.optimistic.length,
    pressSidebar: () => {
      runStateAction(
        sidebarCollapsedRequest(
          {
            setSidebarCollapsed: (value) =>
              new Promise((resolve) => sidebarRequests.push({ value, resolve })),
          },
          !shown().sidebarCollapsed,
        ),
      ).catch(() => undefined);
    },
    pressFolder: () => {
      runStateAction(
        workspaceCollapsedRequest(
          {
            setWorkspaceCollapsed: (_id, value) =>
              new Promise((resolve) => folderRequests.push({ value, resolve })),
          },
          "w1",
          !shown().collapsedWorkspaceIds.includes("w1"),
        ),
      ).catch(() => undefined);
    },
    flush: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
  };
}

test("answers to older presses do not undo the newest press", async () => {
  const h = harness();
  h.pressSidebar();
  expect(h.shown().sidebarCollapsed).toBe(true);
  h.pressSidebar();
  expect(h.shown().sidebarCollapsed).toBe(false);
  h.pressSidebar();
  expect(h.shown().sidebarCollapsed).toBe(true);
  h.pressFolder();
  expect(h.shown().collapsedWorkspaceIds).toEqual(["w1"]);
  h.pressFolder();
  expect(h.shown().collapsedWorkspaceIds).toEqual([]);

  expect(h.sidebarRequests.map((request) => request.value)).toEqual([true, false, true]);
  expect(h.folderRequests.map((request) => request.value)).toEqual([true, false]);

  h.sidebarRequests[0]!.resolve(stateAt(2, true));
  await h.flush();
  expect(h.shown().sidebarCollapsed).toBe(true);
  expect(h.shown().collapsedWorkspaceIds).toEqual([]);

  h.sidebarRequests[1]!.resolve(stateAt(3, false));
  await h.flush();
  expect(h.shown().sidebarCollapsed).toBe(true);
  expect(h.shown().collapsedWorkspaceIds).toEqual([]);

  h.sidebarRequests[2]!.resolve(stateAt(4, true));
  await h.flush();
  expect(h.shown().sidebarCollapsed).toBe(true);
  expect(h.shown().collapsedWorkspaceIds).toEqual([]);
  expect(h.tracker.status(SIDEBAR_COLLAPSED_KEY).phase).toBe("idle");
  // Only the two folder presses are still pending, so no sidebar overlay is left.
  expect(h.optimisticCount()).toBe(2);

  h.folderRequests[0]!.resolve(stateAt(5, true, ["w1"]));
  await h.flush();
  expect(h.shown().sidebarCollapsed).toBe(true);
  expect(h.shown().collapsedWorkspaceIds).toEqual([]);
});
