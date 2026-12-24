import { expect, test } from "@playwright/test";
import { DEFAULT_TURN_SLOT_SETTINGS } from "../../contracts/desktop-state";
import { decodePersistedUiState } from "../../electron/persistence/app-store-persistence";
import { DiskMonitor, GB, type DiskReading } from "../../electron/turn-gate/disk-monitor";

test("readings move the level between normal, low and critical with a 2 GB margin", async () => {
  const changes: DiskReading[] = [];
  let readings: (number | "failed")[] = [];
  const intervals: { callback: () => void; ms: number }[] = [];
  const cleared: unknown[] = [];
  let reads = 0;
  const monitor = new DiskMonitor({
    paths: () => ["D", "W", "P"],
    freeBytes: async (path) => {
      reads += 1;
      const value = readings[["D", "W", "P"].indexOf(path)];
      if (value === "failed" || value === undefined) throw new Error("ENOENT");
      return value * GB;
    },
    timers: {
      setInterval: (callback, ms) => {
        intervals.push({ callback, ms });
        return intervals.length;
      },
      clearInterval: (handle) => cleared.push(handle),
    },
    sampleEveryMs: 5000,
    onChange: (reading) => changes.push(reading),
  });
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  readings = [200, 200, 60];
  monitor.configure({ ...DEFAULT_TURN_SLOT_SETTINGS, diskPauseEnabled: true });
  await flush();
  expect(reads).toBe(3);
  expect(monitor.freeBytes()).toBe(60 * GB);
  expect(intervals.map((i) => i.ms)).toEqual([5000]);

  const steps: [(number | "failed")[], string, number][] = [
    [[200, 200, 60], "normal", 60],
    [[200, 200, 49.9], "low", 49.9],
    [[200, 200, 51.9], "low", 51.9],
    [[200, 200, 52], "normal", 52],
    [[200, 9.9, 52], "critical", 9.9],
    [[200, 11.9, 52], "critical", 11.9],
    [[200, 12, 52], "low", 12],
    [[200, 9, 52], "critical", 9],
    [[200, 200, 200], "normal", 200],
    [[200, 200, "failed"], "normal", 200],
  ];
  for (const [values, level, free] of steps) {
    readings = values;
    intervals[0]!.callback();
    await flush();
    expect(monitor.level()).toBe(level);
    expect(monitor.freeBytes()).toBe(free * GB);
  }

  monitor.configure({ ...DEFAULT_TURN_SLOT_SETTINGS, diskPauseEnabled: false });
  expect(monitor.level()).toBe("normal");
  expect(cleared).toEqual([1]);
});

test("saved turn settings without the disk fields load with the disk pause on", () => {
  const decode = (turnSlots: object) => decodePersistedUiState({ version: 19, turnSlots });
  const defaults = { ...DEFAULT_TURN_SLOT_SETTINGS, cap: 3 };
  expect(decode({ cap: 3 }).turnSlots).toEqual(defaults);
  expect(defaults).toMatchObject({ diskPauseEnabled: true, diskLowGb: 50, diskCriticalGb: 10 });
  expect(
    decode({ diskPauseEnabled: false, diskLowGb: 80, diskCriticalGb: 20 }).turnSlots,
  ).toMatchObject({ diskPauseEnabled: false, diskLowGb: 80, diskCriticalGb: 20 });
  for (const diskLowGb of [0, 10001, 2.5]) {
    expect(() => decode({ diskLowGb })).toThrow(/turnSlots/);
  }
  expect(() => decode({ diskLowGb: 50, diskCriticalGb: 50 })).toThrow(/turnSlots/);
});
