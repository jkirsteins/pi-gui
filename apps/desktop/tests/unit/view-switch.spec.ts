import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type AppView,
  type DesktopAppState,
} from "../../contracts/desktop-state";
import { createActionTracker, type ActionTimers } from "../../src/app/actions/action-tracker";
import { ACTIVE_VIEW_KEY } from "../../src/app/actions/action-keys";
import { createStateActionRunner } from "../../src/app/actions/use-desktop-actions";
import { createNavigation } from "../../src/app/actions/view-switch";
import {
  initialDesktopHydrationModel,
  overlaidSnapshot,
  reduceDesktopHydration,
  type DesktopHydrationEvent,
  type OptimisticPatch,
} from "../../src/app/desktop-app-state";

const noTimers: ActionTimers = { set: () => 0, clear: () => undefined };

function stateAt(revision: number, activeView: AppView): DesktopAppState {
  return { ...createEmptyDesktopAppState(), revision, activeView };
}

function harness() {
  let model = initialDesktopHydrationModel();
  const apply = (event: DesktopHydrationEvent) => {
    model = reduceDesktopHydration(model, event);
  };
  apply({ type: "state-pushed", push: { kind: "full", seq: 1, state: stateAt(1, "threads") } });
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
  const requests: Array<{
    view: AppView;
    resolve: (state: DesktopAppState) => void;
    reject: (error: Error) => void;
  }> = [];
  const switchView = createNavigation({
    runStateAction,
    setActiveView: (view) =>
      new Promise<DesktopAppState>((resolve, reject) => {
        requests.push({ view, resolve, reject });
      }),
    selectSession: () => Promise.reject(new Error("unused")),
    selectWorkspace: () => Promise.reject(new Error("unused")),
  }).switchView;
  let pushSeq = 2;
  return {
    switchView,
    requests,
    tracker,
    shown: () => overlaidSnapshot(model)?.activeView,
    live: () => model.liveSnapshot?.activeView,
    push: (state: DesktopAppState) =>
      apply({ type: "state-pushed", push: { kind: "full", seq: pushSeq++, state } }),
    flush: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
    overlays: () => model.optimistic.length,
    pending: () => tracker.status(ACTIVE_VIEW_KEY).phase === "pending",
  };
}

test("rapid view switches end on the newest view", async () => {
  const h = harness();
  const shown: Array<AppView | undefined> = [];
  for (const view of ["settings", "settings", "skills", "scheduled"] as const) {
    h.switchView(view);
    shown.push(h.shown());
  }
  expect(shown).toEqual(["settings", "settings", "skills", "scheduled"]);
  expect(h.requests.map((request) => request.view)).toEqual(["settings", "skills", "scheduled"]);

  h.push(stateAt(2, "threads"));
  expect(h.shown()).toBe("scheduled");
  for (const [index, revision] of [3, 4, 5].entries()) {
    const request = h.requests[index]!;
    request.resolve(stateAt(revision, request.view));
    await h.flush();
    expect(h.shown()).toBe("scheduled");
  }
  expect(h.pending()).toBe(false);
  expect(h.overlays()).toBe(0);
  expect(h.tracker.status(ACTIVE_VIEW_KEY).phase).toBe("idle");
  expect(h.live()).toBe("scheduled");
});

test("a newer view from main wins once the switch settles", async () => {
  const h = harness();
  h.switchView("scheduled");
  h.push(stateAt(3, "new-thread"));
  expect(h.shown()).toBe("scheduled");
  h.requests[0]!.resolve(stateAt(2, "scheduled"));
  await h.flush();
  expect(h.shown()).toBe("new-thread");
});

test("only the newest view switch reports its failure", async () => {
  const h = harness();
  h.switchView("settings");
  h.switchView("skills");
  h.requests[0]!.reject(new Error("older failure"));
  await h.flush();
  expect(h.shown()).toBe("skills");
  expect(h.tracker.status(ACTIVE_VIEW_KEY).phase).toBe("pending");

  h.requests[1]!.reject(
    new Error("Error invoking remote method 'pi-gui:set-active-view': Error: no view"),
  );
  await h.flush();
  expect(h.shown()).toBe("threads");
  expect(h.tracker.status(ACTIVE_VIEW_KEY)).toMatchObject({ phase: "failed", error: "no view" });

  h.switchView("scheduled");
  const status = h.tracker.status(ACTIVE_VIEW_KEY);
  expect(status.phase).toBe("pending");
  expect(status).not.toHaveProperty("error");
});
