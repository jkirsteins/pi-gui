import { expect, test } from "@playwright/test";
import { DEFAULT_TURN_SLOT_SETTINGS, type TurnSlotSettings } from "../../contracts/desktop-state";
import { LoadMonitor } from "../../electron/turn-gate/load-monitor";
import { TurnGate } from "../../electron/turn-gate/turn-gate";

function makeGate(settings: Partial<TurnSlotSettings>) {
  const running = new Set<string>();
  const dialogs = new Set<string>();
  const viewed = new Set<string>();
  const low = new Set<string>();
  const facts = Object.freeze({
    isRunning: (key: string) => running.has(key),
    hasOpenDialog: (key: string) => dialogs.has(key),
    isViewed: (key: string) => viewed.has(key),
    isLowPriorityChild: (key: string) => low.has(key),
    runningKeys: () => [...running],
  });
  const onChange = { calls: 0 };
  const gate = new TurnGate(facts, () => {
    onChange.calls += 1;
  });
  gate.setSettings({ ...DEFAULT_TURN_SLOT_SETTINGS, ...settings });
  const granted: string[] = [];
  const request = (key: string, starter: "agent" | "schedule" = "agent") => {
    const result = gate.request(key, starter);
    result.ready.then(
      () => granted.push(key),
      () => undefined,
    );
    return result;
  };
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return { gate, running, dialogs, viewed, low, granted, request, flush, onChange };
}

test("the gate counts running turns without an open question and grants held starts in order", async () => {
  const { gate, running, dialogs, granted, request, flush } = makeGate({ cap: 2 });
  running.add("A");
  running.add("B");
  dialogs.add("B");

  const d1 = request("D");
  const e = request("E");
  const d2 = request("D");
  await flush();
  expect(d1.held).toBe(false);
  expect(granted).toEqual(["D"]);
  expect(e.held).toBe(true);
  expect(gate.waitReason("E")).toBe("slot");
  expect(d2.held).toBe(true);
  expect(gate.waitReason("D")).toBeUndefined();

  running.add("D");
  gate.update();
  await flush();
  expect(granted).toEqual(["D", "D"]);

  dialogs.delete("B");
  gate.update();
  running.delete("A");
  gate.update();
  await flush();
  expect(gate.waitReason("E")).toBe("slot");

  running.delete("D");
  gate.update();
  await flush();
  expect(granted).toEqual(["D", "D", "E"]);

  gate.noteQueued("m1", "user");
  const controller = new AbortController();
  let userGranted = false;
  gate.acquire("C", "m1", controller.signal).then(
    () => {
      userGranted = true;
    },
    () => undefined,
  );
  await flush();
  expect(userGranted).toBe(true);
  running.add("C");
  gate.update();
  expect([...running].sort()).toEqual(["B", "C"]);
});

test("high load holds scheduled runs, reviewers and babysitters only", async () => {
  const { gate, viewed, low, granted, request, flush } = makeGate({
    cap: 10,
    loadPauseEnabled: true,
  });
  gate.setLoadHigh(true);
  low.add("R");
  low.add("Y");
  low.add("V");
  viewed.add("V");

  request("S", "schedule");
  request("R");
  request("Y");
  request("L");
  request("O");
  request("V");
  gate.noteQueued("u1", "user");
  gate.acquire("U", "u1", new AbortController().signal).then(
    () => granted.push("U"),
    () => undefined,
  );
  await flush();

  expect(gate.waitReason("S")).toBe("load");
  expect(gate.waitReason("R")).toBe("load");
  expect(gate.waitReason("Y")).toBe("load");
  expect(granted.sort()).toEqual(["L", "O", "U", "V"]);

  viewed.add("R");
  gate.update();
  expect(gate.waitReason("R")).toBe("load");

  gate.resume("R");
  await flush();
  expect(granted).toContain("R");
  expect(gate.waitReason("R")).toBeUndefined();

  granted.length = 0;
  gate.setLoadHigh(false);
  await flush();
  expect(granted).toEqual(["S", "Y"]);
});

test("the load turns high at once and normal only after the resume delay", () => {
  const calls: string[] = [];
  let loadAverage = 0;
  let now = 0;
  const states: boolean[] = [];
  const monitor = new LoadMonitor({
    readLoad: () => ({ loadAverage, cores: 10 }),
    now: () => now,
    timers: {
      setInterval: (_callback, ms) => {
        calls.push(`set ${ms}`);
        return "handle";
      },
      clearInterval: (handle) => calls.push(`clear ${String(handle)}`),
    },
    sampleEveryMs: 5000,
    onChange: (high) => states.push(high),
  });
  monitor.configure({
    ...DEFAULT_TURN_SLOT_SETTINGS,
    loadPauseEnabled: true,
    pauseAbove: 2.0,
    resumeBelow: 1.5,
    resumeAfterSeconds: 60,
  });
  expect(calls).toEqual(["set 5000"]);

  const readings: Array<[number, number]> = [
    [10, 0],
    [18, 5],
    [20, 10],
    [14, 15],
    [16, 45],
    [14, 50],
    [14, 109.999],
    [14, 110],
    [18, 115],
    [25, 120],
  ];
  const expected = [false, false, true, true, true, true, true, false, false, true];
  const actual: boolean[] = [];
  for (const [average, seconds] of readings) {
    loadAverage = average;
    now = seconds * 1000;
    monitor.sample();
    actual.push(states.at(-1) ?? false);
  }
  expect(actual).toEqual(expected);

  monitor.configure({ ...DEFAULT_TURN_SLOT_SETTINGS, loadPauseEnabled: false });
  expect(calls).toEqual(["set 5000", "clear handle"]);
  expect(states.at(-1)).toBe(false);
});
