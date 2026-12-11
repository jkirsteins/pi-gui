import { expect, test } from "@playwright/test";
import { SaveScheduler } from "../../electron/persistence/save-scheduler";

/** A test clock: `advanceTo` runs due timers in time order, then creation order. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void }>();
  return {
    now: () => now,
    setTimeout: (callback: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimeout: (id: unknown) => void timers.delete(id as number),
    advanceTo(time: number) {
      for (;;) {
        const due = [...timers]
          .filter(([, timer]) => timer.at <= time)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].callback();
      }
      now = time;
    },
  };
}

test("a burst saves at least once per second and spaced requests save 250 ms after each", () => {
  const clock = fakeClock();
  const saves: number[] = [];
  const scheduler = new SaveScheduler(() => saves.push(clock.now()), clock);
  for (let t = 0; t <= 2_900; t += 100) {
    clock.advanceTo(t);
    scheduler.request();
  }
  clock.advanceTo(5_000);
  expect(saves).toEqual([1_000, 2_000, 3_000]);

  saves.length = 0;
  for (const t of [10_000, 10_400, 10_800]) {
    clock.advanceTo(t);
    scheduler.request();
  }
  clock.advanceTo(12_000);
  expect(saves).toEqual([10_250, 10_650, 11_050]);
});
