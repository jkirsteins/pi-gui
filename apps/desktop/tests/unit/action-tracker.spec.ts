import { expect, test } from "@playwright/test";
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
  let runs = 0;
  const start = (key: string) => {
    const ticket = tracker.begin(key, "Working...");
    if (ticket) {
      runs += 1;
    }
    return ticket;
  };

  const first = start("thread-archive:w:1");
  expect(first).not.toBeNull();
  expect(start("thread-archive:w:1")).toBeNull();
  expect(start("thread-archive:w:2")).not.toBeNull();
  expect(runs).toBe(2);

  tracker.settle(first!, { ok: true });
  expect(start("thread-archive:w:1")).not.toBeNull();
  expect(runs).toBe(3);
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
