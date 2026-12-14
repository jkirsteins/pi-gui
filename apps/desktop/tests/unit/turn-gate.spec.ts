import { expect, test } from "@playwright/test";
import { DEFAULT_TURN_SLOT_SETTINGS, type TurnSlotSettings } from "../../contracts/desktop-state";
import { LoadMonitor } from "../../electron/turn-gate/load-monitor";
import { TurnGate, isTurnStartPaused } from "../../electron/turn-gate/turn-gate";
import { formatLoadMark } from "../../src/features/settings/load-mark";

function makeGate(settings: Partial<TurnSlotSettings>) {
  const running = new Set<string>();
  const dialogs = new Set<string>();
  const viewed = new Set<string>();
  const low = new Set<string>();
  const paused = new Set<string>();
  const facts = Object.freeze({
    isRunning: (key: string) => running.has(key),
    hasOpenDialog: (key: string) => dialogs.has(key),
    isViewed: (key: string) => viewed.has(key),
    isLowPriorityChild: (key: string) => low.has(key),
    runningKeys: () => [...running],
    isPaused: (key: string) => paused.has(key),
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
  return { gate, running, dialogs, viewed, low, paused, granted, request, flush, onChange };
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

  // C's queued user message is granted at once and holds a slot before C runs, while E waits.
  gate.noteQueued("m1", "user");
  let userGranted = false;
  gate.acquire("C", "m1", new AbortController().signal).then(
    () => {
      userGranted = true;
    },
    () => undefined,
  );
  await flush();
  expect(userGranted).toBe(true);
  expect(gate.waitReason("E")).toBe("slot");

  running.delete("D");
  gate.update();
  await flush();
  expect(gate.waitReason("E")).toBe("slot");

  running.add("C");
  gate.update();
  await flush();
  expect(gate.waitReason("E")).toBe("slot");

  running.delete("C");
  gate.update();
  await flush();
  expect(granted).toEqual(["D", "D", "E"]);
});

test("a driver grant is released only by its own message", async () => {
  const { gate, granted, request, flush } = makeGate({ cap: 1 });
  gate.acquire("B", "m1", new AbortController().signal).then(
    () => granted.push("B"),
    () => undefined,
  );
  await flush();
  expect(granted).toEqual(["B"]);
  request("C");
  expect(gate.waitReason("C")).toBe("slot");

  gate.release("B", "other");
  await flush();
  expect(gate.waitReason("C")).toBe("slot");
  gate.release("B", "m1");
  await flush();
  expect(granted).toEqual(["B", "C"]);
});

test("a user start passes an older held start of its thread", async () => {
  const { gate, running, granted, request, flush } = makeGate({ cap: 1 });
  running.add("A");
  request("C");
  expect(gate.waitReason("C")).toBe("slot");

  gate.noteQueued("u1", "user");
  gate.acquire("C", "u1", new AbortController().signal).then(
    () => granted.push("user"),
    () => undefined,
  );
  await flush();
  expect(granted).toEqual(["user"]);
  expect(gate.waitReason("C")).toBeUndefined();

  running.add("C");
  gate.update();
  await flush();
  expect(granted).toEqual(["user", "C"]);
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
  let loadAverage = 10;
  let now = 0;
  let reads = 0;
  let tick: (() => void) | undefined;
  let high = false;
  const monitor = new LoadMonitor({
    readLoad: () => {
      reads += 1;
      return { loadAverage, cores: 10 };
    },
    now: () => now,
    timers: {
      setInterval: (callback, ms) => {
        calls.push(`set ${ms}`);
        tick = callback;
        return "handle";
      },
      clearInterval: (handle) => calls.push(`clear ${String(handle)}`),
    },
    sampleEveryMs: 5000,
    onChange: (value) => {
      high = value;
    },
  });
  monitor.configure({
    ...DEFAULT_TURN_SLOT_SETTINGS,
    loadPauseEnabled: true,
    pauseAbove: 2.0,
    resumeBelow: 1.5,
    resumeAfterSeconds: 60,
  });
  // The first reading is taken at once, before any interval fires.
  expect(reads).toBe(1);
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
  const actual = [high];
  for (const [average, seconds] of readings.slice(1)) {
    loadAverage = average;
    now = seconds * 1000;
    const before = reads;
    tick?.();
    expect(reads).toBe(before + 1);
    actual.push(high);
  }
  expect(actual).toEqual(expected);

  const readsBeforeOff = reads;
  monitor.configure({ ...DEFAULT_TURN_SLOT_SETTINGS, loadPauseEnabled: false });
  expect(calls).toEqual(["set 5000", "clear handle"]);
  expect(high).toBe(false);
  expect(reads).toBe(readsBeforeOff);
});

test("a changed Resume below starts the resume delay again", () => {
  let high = false;
  const monitor = new LoadMonitor({
    readLoad: () => ({ loadAverage: 0, cores: 10 }),
    now: () => 0,
    timers: { setInterval: () => "handle", clearInterval: () => undefined },
    sampleEveryMs: undefined,
    onChange: (value) => {
      high = value;
    },
  });
  const settings = { ...DEFAULT_TURN_SLOT_SETTINGS, loadPauseEnabled: true };
  monitor.configure(settings);
  monitor.feed(2.5, 0);
  monitor.feed(1.4, 5000);
  expect(high).toBe(true);
  monitor.configure({ ...settings, resumeBelow: 1.0 });
  monitor.feed(0.9, 65_000);
  expect(high).toBe(true);
  monitor.feed(0.9, 125_000);
  expect(high).toBe(false);
});

test("a load mark shows every decimal it has", () => {
  expect(formatLoadMark(2)).toBe("2.0");
  expect(formatLoadMark(1.5)).toBe("1.5");
  expect(formatLoadMark(1.54)).toBe("1.54");
  expect(formatLoadMark(0.125)).toBe("0.125");
});

test("the turn gate holds every start of a paused tree", async () => {
  const { gate, running, paused, granted, flush } = makeGate({
    cap: 2,
    loadPauseEnabled: true,
  });
  gate.setLoadHigh(true);
  paused.add("P");

  // The user's, an agent's and a schedule's start for P; two other threads start too.
  const asked: string[] = [];
  const ask = (key: string, messageId: string, starter: "user" | "agent" | "schedule") => {
    gate.noteQueued(messageId, starter);
    gate.acquire(key, messageId, new AbortController().signal).then(
      () => {
        granted.push(messageId);
        asked.push(messageId);
      },
      () => undefined,
    );
  };
  ask("P", "p-user", "user");
  ask("P", "p-agent", "agent");
  ask("P", "p-schedule", "schedule");
  ask("X", "x1", "agent");
  ask("Y", "y1", "agent");
  await flush();
  expect(granted).toEqual(["x1", "y1"]);
  expect(gate.waitReason("P")).toBeUndefined();
  expect(gate.pending("P")).toBe(true);

  // "Resume anyway" and a normal load change nothing for P.
  gate.setLoadHigh(false);
  gate.resume("P");
  await flush();
  expect(granted).toEqual(["x1", "y1"]);

  // A main start for a thread that waits for a slot is rejected once its tree is paused.
  running.add("A");
  running.add("B");
  let rejected: unknown;
  const q = gate.request("Q", "agent");
  q.ready.catch((error: unknown) => {
    rejected = error;
  });
  expect(q.held).toBe(true);
  expect(gate.waitReason("Q")).toBe("slot");
  paused.add("Q");
  gate.update();
  await flush();
  expect(isTurnStartPaused(rejected)).toBe(true);
  expect(gate.waitReason("Q")).toBeUndefined();
  // A main start for a paused thread is rejected at once.
  let again: unknown;
  gate.request("P", "agent").ready.catch((error: unknown) => {
    again = error;
  });
  await flush();
  expect(isTurnStartPaused(again)).toBe(true);

  // Resumed, and with a slot free, P's starts are granted in the order they asked.
  running.clear();
  paused.delete("P");
  gate.update();
  await flush();
  expect(granted).toEqual(["x1", "y1", "p-user"]);
  running.add("P");
  gate.update();
  running.delete("P");
  gate.update();
  await flush();
  expect(granted.slice(3)).toEqual(["p-agent"]);
  running.add("P");
  gate.update();
  running.delete("P");
  gate.update();
  await flush();
  expect(granted.slice(3)).toEqual(["p-agent", "p-schedule"]);
});
