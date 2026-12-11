import { expect, test } from "@playwright/test";
import { applyDesktopStateDelta } from "../../contracts/desktop-state-delta";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import type { PiDesktopStatePush } from "../../contracts/ipc";
import { StatePushScheduler } from "../../electron/windows/state-push-scheduler";

function harness() {
  let now = 0;
  const timers: { at: number; callback: () => void; id: number }[] = [];
  let nextId = 0;
  const sent: { at: number; push: PiDesktopStatePush }[] = [];
  const scheduler = new StatePushScheduler({
    intervalMs: 50,
    now: () => now,
    send: (push) => sent.push({ at: now, push }),
    setTimer: (callback, ms) => {
      const id = nextId++;
      timers.push({ at: now + ms, callback, id });
      return id;
    },
    clearTimer: (handle) => {
      const index = timers.findIndex((timer) => timer.id === handle);
      if (index >= 0) timers.splice(index, 1);
    },
  });
  const advanceTo = (to: number) => {
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const due = timers[0];
      if (!due || due.at > to) break;
      timers.shift();
      now = due.at;
      due.callback();
    }
    now = to;
  };
  return { scheduler, sent, advanceTo };
}

function state(extra: Partial<DesktopAppState>): DesktopAppState {
  return { ...createEmptyDesktopAppState(), ...extra };
}

test("a waiting push keeps the draft sync source and a newer extension UI update", () => {
  const { scheduler, sent, advanceTo } = harness();
  scheduler.update(
    state({ revision: 9, composerDraftSyncNonce: 4, composerDraftSyncSource: "state" }),
  );
  expect(sent.map((s) => s.push.kind)).toEqual(["full"]);

  advanceTo(10);
  scheduler.update(
    state({ revision: 10, composerDraftSyncNonce: 5, composerDraftSyncSource: "remote-persist" }),
  );
  advanceTo(20);
  scheduler.update(
    state({ revision: 11, composerDraftSyncNonce: 5, composerDraftSyncSource: "persist" }),
  );
  advanceTo(30);
  scheduler.foldExtensionUi({
    sessionKey: "w:s",
    revision: 12,
    ui: { title: "Spinner" } as never,
  });
  advanceTo(49);
  expect(sent).toHaveLength(1);
  advanceTo(50);
  expect(sent).toHaveLength(2);
  const first = sent[0]!.push;
  const second = sent[1]!;
  expect(second.at).toBe(50);
  expect(second.push.kind).toBe("delta");
  if (first.kind !== "full" || second.push.kind !== "delta") throw new Error("unexpected kinds");
  const rebuilt = applyDesktopStateDelta(first.state, second.push.delta);
  expect(rebuilt.revision).toBe(12);
  expect(rebuilt.composerDraftSyncNonce).toBe(5);
  expect(rebuilt.composerDraftSyncSource).toBe("remote-persist");
  expect((rebuilt.sessionExtensionUiBySession["w:s"] as unknown as { title: string }).title).toBe(
    "Spinner",
  );
});

test("an older state does not replace a newer waiting push", () => {
  const { scheduler, sent, advanceTo } = harness();
  scheduler.update(state({ revision: 9 }));
  advanceTo(10);
  scheduler.update(state({ revision: 10, composerDraft: "new draft" }));
  advanceTo(15);
  scheduler.foldExtensionUi({ sessionKey: "w:s", revision: 11, ui: { title: "Spinner" } as never });
  advanceTo(20);
  scheduler.update(state({ revision: 10, composerDraft: "new draft" }));
  advanceTo(50);
  expect(sent).toHaveLength(2);
  const first = sent[0]!.push;
  const second = sent[1]!.push;
  if (first.kind !== "full" || second.kind !== "delta") throw new Error("unexpected kinds");
  const rebuilt = applyDesktopStateDelta(first.state, second.delta);
  expect(rebuilt.revision).toBe(11);
  expect(rebuilt.composerDraft).toBe("new draft");
  expect((rebuilt.sessionExtensionUiBySession["w:s"] as unknown as { title: string }).title).toBe(
    "Spinner",
  );
  advanceTo(60);
  scheduler.update(state({ revision: 10, composerDraft: "new draft" }));
  advanceTo(200);
  expect(sent).toHaveLength(2);
});

test("push spacing ignores a wall clock set back", async () => {
  const sent: PiDesktopStatePush[] = [];
  const realNow = Date.now.bind(Date);
  let offset = 0;
  // Installed before the scheduler exists, so a default clock read from Date.now sees it.
  Date.now = () => realNow() + offset;
  const scheduler = new StatePushScheduler({ send: (push) => sent.push(push) });
  try {
    scheduler.update(state({ revision: 1 }));
    expect(sent).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 60));
    offset = -60_000;
    scheduler.update(state({ revision: 2 }));
    expect(sent).toHaveLength(2);
  } finally {
    Date.now = realNow;
    scheduler.dispose();
  }
});
