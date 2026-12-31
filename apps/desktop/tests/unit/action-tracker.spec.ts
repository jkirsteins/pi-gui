import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import { createStateActionRunner } from "../../src/app/actions/use-desktop-actions";
import { createActionTracker, type ActionTimers } from "../../src/app/actions/action-tracker";

function fakeTimers() {
  let now = 0;
  const scheduled = new Map<number, { at: number; callback: () => void }>();
  let nextHandle = 1;
  const timers: ActionTimers = {
    set: (callback, ms) => {
      const handle = nextHandle++;
      scheduled.set(handle, { at: now + ms, callback });
      return handle;
    },
    clear: (handle) => {
      scheduled.delete(handle as number);
    },
  };
  const advanceTo = (ms: number) => {
    now = ms;
    for (const [handle, entry] of [...scheduled]) {
      if (entry.at <= now) {
        scheduled.delete(handle);
        entry.callback();
      }
    }
  };
  return { timers, advanceTo };
}

function indicatorVisible(status: ReturnType<ReturnType<typeof createActionTracker>["status"]>) {
  return status.phase === "pending" && status.indicatorVisible;
}

test("a quiet action is pending and keeps its error, and never shows the indicator", () => {
  const clock = fakeTimers();
  const tracker = createActionTracker({ timers: clock.timers });
  const ticket = tracker.begin("a", "Removing...", { quiet: true })!;
  clock.advanceTo(10_000);
  expect(tracker.status("a")).toMatchObject({ phase: "pending", indicatorVisible: false });
  expect(tracker.begin("a", "Removing...", { quiet: true })).toBeNull();
  tracker.settle(ticket, { ok: false, error: new Error("refused") });
  expect(tracker.status("a")).toMatchObject({ phase: "failed", error: "refused" });
});

test("an action that settles before the delay never shows its indicator", () => {
  const clock = fakeTimers();
  const tracker = createActionTracker({ timers: clock.timers });
  const seen: boolean[] = [];
  tracker.subscribe(() => seen.push(indicatorVisible(tracker.status("a"))));

  const ticket = tracker.begin("a", "Archiving...");
  expect(ticket).not.toBeNull();
  expect(tracker.status("a").phase).toBe("pending");
  clock.advanceTo(100);
  expect(tracker.status("a").phase).toBe("pending");
  expect(indicatorVisible(tracker.status("a"))).toBe(false);
  tracker.settle(ticket!, { ok: true });
  clock.advanceTo(400);

  expect(tracker.status("a").phase).toBe("idle");
  expect(seen).not.toContain(true);
});

test("an action still pending after the delay shows its indicator until it settles", () => {
  const clock = fakeTimers();
  const tracker = createActionTracker({ timers: clock.timers });
  const ticket = tracker.begin("a", "Archiving...")!;

  clock.advanceTo(149);
  expect(indicatorVisible(tracker.status("a"))).toBe(false);
  clock.advanceTo(150);
  expect(indicatorVisible(tracker.status("a"))).toBe(true);
  const status = tracker.status("a");
  expect(status.phase === "pending" && status.label).toBe("Archiving...");
  clock.advanceTo(2000);
  expect(indicatorVisible(tracker.status("a"))).toBe(true);
  tracker.settle(ticket, { ok: true });
  expect(tracker.status("a").phase).toBe("idle");
});

test("a second start of a pending action runs nothing", async () => {
  const tracker = createActionTracker({ timers: fakeTimers().timers });
  const runAction = createStateActionRunner(
    { setSnapshot: () => undefined, addOptimistic: () => 1, settleOptimistic: () => undefined },
    tracker,
  );
  const answer = createEmptyDesktopAppState();
  const calls: string[] = [];
  const releases: Array<() => void> = [];
  const work = (name: string) => () => {
    calls.push(name);
    return new Promise<DesktopAppState>((resolve) => {
      releases.push(() => resolve(answer));
    });
  };

  const first = runAction({ key: "thread-archive:w:1", label: "Archiving...", run: work("first") });
  expect(calls).toEqual(["first"]);

  const duplicate = await runAction({
    key: "thread-archive:w:1",
    label: "Archiving...",
    run: work("duplicate"),
  });
  expect(duplicate).toEqual({ kind: "skipped" });
  expect(calls).toEqual(["first"]);

  const other = runAction({ key: "thread-archive:w:2", label: "Archiving...", run: work("other") });
  expect(calls).toEqual(["first", "other"]);

  releases[0]!();
  expect((await first).kind).toBe("succeeded");
  const retry = runAction({ key: "thread-archive:w:1", label: "Archiving...", run: work("retry") });
  expect(calls).toEqual(["first", "other", "retry"]);
  releases[1]!();
  releases[2]!();
  expect((await other).kind).toBe("succeeded");
  expect((await retry).kind).toBe("succeeded");
});

test("a failed action keeps its error until dismissed or run again", () => {
  const tracker = createActionTracker({ timers: fakeTimers().timers });
  const first = tracker.begin("a", "Saving...")!;
  tracker.settle(first, { ok: false, error: new Error("disk full") });
  expect(tracker.status("a")).toMatchObject({ phase: "failed", error: "disk full" });

  tracker.dismiss("a");
  expect(tracker.status("a").phase).toBe("idle");

  const second = tracker.begin("a", "Saving...")!;
  tracker.settle(second, { ok: false, error: new Error("disk full") });
  expect(tracker.status("a")).toMatchObject({ phase: "failed", error: "disk full" });

  const third = tracker.begin("a", "Saving...")!;
  expect(third).not.toBeNull();
  expect(tracker.status("a")).toMatchObject({ phase: "pending" });
  expect(tracker.status("a")).not.toHaveProperty("error");
});

test("a rejected request shows only its message", () => {
  const tracker = createActionTracker({ timers: fakeTimers().timers });
  const ticket = tracker.begin("a", "Archiving...")!;
  tracker.settle(ticket, {
    ok: false,
    error: new Error("Error invoking remote method 'pi-gui:archive-session': Error: disk full"),
  });
  expect(tracker.status("a")).toMatchObject({ phase: "failed", error: "disk full" });
});

test("a pending action does not hide the error or progress of another key", () => {
  const clock = fakeTimers();
  const tracker = createActionTracker({ timers: clock.timers });
  tracker.settle(tracker.begin("pin", "Pinning...")!, {
    ok: false,
    error: new Error("pin failed"),
  });
  tracker.begin("archive", "Archiving...");
  tracker.begin("read", "Marking as read...");
  clock.advanceTo(150);

  expect(tracker.statuses(["pin", "archive", "read"])).toMatchObject([
    { phase: "failed", key: "pin", error: "pin failed" },
    { phase: "pending", key: "archive", indicatorVisible: true },
    { phase: "pending", key: "read", indicatorVisible: true },
  ]);
});

test("a released action frees its key and still reports a late failure", async () => {
  const clock = fakeTimers();
  const tracker = createActionTracker({ timers: clock.timers });
  const runAction = createStateActionRunner(
    { setSnapshot: () => undefined, addOptimistic: () => 1, settleOptimistic: () => undefined },
    tracker,
  );
  const key = "composer-send:w:1";

  let answerFirst: (state: DesktopAppState) => void = () => undefined;
  const first = runAction({
    key,
    label: "Sending...",
    run: (release) => {
      release();
      return new Promise<DesktopAppState>((resolve) => {
        answerFirst = resolve;
      });
    },
  });
  expect(tracker.status(key).phase).toBe("idle");
  clock.advanceTo(200);
  expect(tracker.status(key).phase).toBe("idle");
  expect(indicatorVisible(tracker.status(key))).toBe(false);

  let secondRan = false;
  const second = await runAction({
    key,
    label: "Sending...",
    run: async () => {
      secondRan = true;
      return createEmptyDesktopAppState();
    },
  });
  expect(secondRan).toBe(true);
  expect(second.kind).toBe("succeeded");

  answerFirst({ ...createEmptyDesktopAppState(), actionError: "late failure" });
  expect((await first).kind).toBe("failed");
  expect(tracker.status(key)).toEqual({ phase: "failed", key, error: "late failure" });

  const otherKey = "composer-send:w:2";
  let answerOther: (state: DesktopAppState) => void = () => undefined;
  const other = runAction({
    key: otherKey,
    label: "Sending...",
    run: (release) => {
      release();
      return new Promise<DesktopAppState>((resolve) => {
        answerOther = resolve;
      });
    },
  });
  answerOther(createEmptyDesktopAppState());
  expect((await other).kind).toBe("succeeded");
  expect(tracker.status(otherKey).phase).toBe("idle");
});
