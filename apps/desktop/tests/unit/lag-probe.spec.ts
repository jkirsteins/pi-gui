import { EventEmitter } from "node:events";
import { mkdtempSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createLagProbe,
  fitBlockRecord,
  tagMethodGroups,
  tagMethods,
  storeRendererBatch,
  wrapIpcRegistrar,
  type LagProbe,
  type LagProbeOptions,
} from "../../electron/diagnostics/lag-probe-core";
import {
  RecordingSink,
  fileRecordingIo,
  openRecording,
} from "../../electron/diagnostics/lag-probe-files";
import {
  decodeRendererBatch,
  recordingFileName,
  type LagRecord,
  type LagSummaryRecord,
} from "../../electron/diagnostics/lag-probe-format";
import { constants } from "node:perf_hooks";
import { drainGcObserver, startupBlockMs } from "../../electron/diagnostics/lag-probe";
import { setActiveLagProbe } from "../../electron/diagnostics/lag-probe-active";
import { copyStateSharingChildren } from "../../electron/application/app-store-utils";
import { createEmptyDesktopAppState, type WorkspaceRecord } from "../../contracts/desktop-state";
import { toolRefId } from "../../contracts/workbench";
import { createRendererLagProbe } from "../../electron/diagnostics/lag-probe-renderer-core";

const START_INFO = {
  appVersion: "1.0.0",
  electronVersion: "37",
  platform: "darwin",
  cores: 10,
  pid: 42,
  processStartAt: 1000,
};

interface Harness {
  readonly probe: LagProbe;
  readonly clock: { time: number; now(): number };
  readonly timers: { intervals: { callback: () => void; ms: number }[] };
  readonly writes: LagRecord[][];
  readonly cpu: { machineCpuPct: number; appCpuPct: number };
  /** Fires the tick, flush, summary or load timer. */
  fire(name: "tick" | "flush" | "summary" | "load"): void;
  /** Flushes and returns every record written so far. */
  records(): LagRecord[];
}

const TIMER_ORDER = ["tick", "flush", "summary", "load"] as const;

function harness(overrides: Partial<LagProbeOptions> = {}, startAt = 1_000_000): Harness {
  const clock = {
    time: startAt,
    now() {
      return this.time;
    },
  };
  const timers = { intervals: [] as { callback: () => void; ms: number }[] };
  const writes: LagRecord[][] = [];
  const cpu = { machineCpuPct: 70, appCpuPct: 10 };
  const probe = createLagProbe({
    enabled: true,
    process: "main",
    clock,
    timers: {
      setInterval(callback, ms) {
        timers.intervals.push({ callback, ms });
        return timers.intervals.length - 1;
      },
      clearInterval() {},
    },
    sink: { write: (records) => void writes.push([...records]) },
    cpu: { read: () => ({ load1: 3, cores: 10, ...cpu }) },
    startInfo: START_INFO,
    ...overrides,
  });
  const api: Harness = {
    probe,
    clock,
    timers,
    writes,
    cpu,
    fire(name) {
      timers.intervals[TIMER_ORDER.indexOf(name)]?.callback();
    },
    records() {
      api.fire("flush");
      return writes.flat();
    },
  };
  probe.start();
  return api;
}

const blocks = (records: readonly LagRecord[]) =>
  records.flatMap((record) => (record.type === "block" ? [record] : []));

function lateTick(h: Harness, delayMs: number): void {
  h.clock.time += 50 + delayMs;
  h.fire("tick");
}

test.describe("lag probe core", () => {
  test("the startup block hook runs only in the app's test modes", () => {
    const block = "120";
    expect(startupBlockMs({ PI_APP_TEST_STARTUP_BLOCK_MS: block })).toBe(0);
    for (const mode of ["0", "1"]) {
      expect(startupBlockMs({ PI_APP_TEST_MODE: mode, PI_APP_TEST_STARTUP_BLOCK_MS: block })).toBe(
        0,
      );
    }
    for (const mode of ["background", "foreground"]) {
      expect(startupBlockMs({ PI_APP_TEST_MODE: mode, PI_APP_TEST_STARTUP_BLOCK_MS: block })).toBe(
        120,
      );
    }
    expect(
      startupBlockMs({ PI_APP_TEST_MODE: "background", PI_APP_TEST_STARTUP_BLOCK_MS: "x" }),
    ).toBe(0);
  });

  test("milestones carry their offset from process start and are kept once per name", () => {
    const h = harness({}, 4000);
    h.clock.time = 4500;
    h.probe.milestone("app-ready");
    h.clock.time = 4600;
    h.probe.milestone("app-ready");
    storeRendererBatch(h.probe, 1, [{ type: "milestone", at: 5000, name: "first-paint" }]);
    storeRendererBatch(h.probe, 2, [{ type: "milestone", at: 5200, name: "first-paint" }]);
    storeRendererBatch(h.probe, 1, [{ type: "milestone", at: 5300, name: "app-ready" }]);
    storeRendererBatch(h.probe, 1, [{ type: "milestone", at: 5400, name: "bogus" }]);
    h.probe.shutdown();
    const records = h.writes.flat();
    const start = records.find((record) => record.type === "start");
    expect(start?.type === "start" ? start.processStartAt : undefined).toBe(1000);
    expect(records.filter((record) => record.type === "milestone")).toEqual([
      { type: "milestone", at: 4500, name: "app-ready", sinceProcessStart: 3500 },
      {
        type: "milestone",
        at: 5000,
        name: "first-paint",
        sinceProcessStart: 4000,
        windowId: 1,
      },
    ]);
  });
  test("a disabled probe starts no timers and runs sections directly", () => {
    const timerCalls: number[] = [];
    const writes: unknown[] = [];
    const probe = createLagProbe({
      enabled: false,
      process: "main",
      clock: { now: () => 0 },
      timers: {
        setInterval(_callback, ms) {
          timerCalls.push(ms);
          return 0;
        },
        clearInterval() {},
      },
      sink: { write: (records) => void writes.push(records) },
      startInfo: START_INFO,
    });
    expect(probe.section("anything", () => 42)).toBe(42);
    probe.start();
    probe.shutdown();
    expect(timerCalls).toEqual([]);
    expect(writes).toEqual([]);
  });

  test("section wrappers time handlers and methods under their names", () => {
    const h = harness();
    const handlers = new Map<string, (event: never, ...args: never[]) => unknown>();
    const registrar = {
      handle: (channel: string, listener: (event: never, ...args: never[]) => unknown) =>
        void handlers.set(channel, listener),
      emit: () => false,
    };
    wrapIpcRegistrar(registrar, h.probe);
    registrar.handle("x:slow", () => {
      h.clock.time += 120;
      return "handled";
    });
    registrar.handle("x:throws", () => {
      throw new Error("boom");
    });
    const driver = tagMethods(
      {
        open() {
          h.clock.time += 80 - 30;
          h.probe.section("inner", () => {
            h.clock.time += 30;
          });
          return "opened";
        },
      },
      "driver:",
      h.probe,
    );
    const catalog = tagMethodGroups(
      {
        sessions: {
          upsertSession() {
            h.clock.time += 10;
            return "saved";
          },
        },
      },
      "catalog:",
      h.probe,
    );
    expect(handlers.get("x:slow")?.({} as never)).toBe("handled");
    expect(() => handlers.get("x:throws")?.({} as never)).toThrow("boom");
    expect(driver.open()).toBe("opened");
    expect(catalog.sessions.upsertSession()).toBe("saved");
    h.fire("summary");
    const summary = h.records().find((record) => record.type === "summary");
    if (summary?.type !== "summary") throw new Error("no summary");
    expect(summary.sections["ipc:x:slow"]).toMatchObject({ calls: 1, total: 120 });
    expect(summary.sections["ipc:x:throws"]).toMatchObject({ calls: 1 });
    expect(summary.sections["driver:open"]).toMatchObject({ calls: 1, total: 50 });
    expect(summary.sections["inner"]).toMatchObject({ calls: 1, total: 30 });
    expect(summary.sections["catalog:sessions.upsertSession"]).toMatchObject({
      calls: 1,
      total: 10,
    });
  });

  test("block attribution clips sections to the tick window", () => {
    const probe = harness({}, 1000);
    probe.clock.time = 980;
    probe.probe.section("a", () => {
      probe.clock.time = 1020;
    });
    probe.clock.time = 1030;
    probe.probe.section("b", () => {
      probe.clock.time = 1230;
    });
    probe.clock.time = 1250;
    probe.fire("tick");
    const [block] = blocks(probe.records());
    expect(block).toMatchObject({
      delay: 200,
      sections: [
        ["b", 200],
        ["a", 20],
      ],
      untagged: 0,
    });
  });

  test("a system suspend does not count as a block", () => {
    const h = harness();
    h.probe.suspend();
    h.clock.time += 10_000;
    h.probe.resume();
    h.fire("tick");
    const records = h.records();
    expect(blocks(records)).toEqual([]);
    expect(records.map((record) => record.type)).toEqual(
      expect.arrayContaining(["suspend", "resume"]),
    );
  });

  test("blocks carry the busy flag of the latest load sample", () => {
    const h = harness();
    h.cpu.machineCpuPct = 70;
    h.cpu.appCpuPct = 10;
    h.fire("load");
    lateTick(h, 100);
    h.cpu.machineCpuPct = 50;
    h.fire("load");
    lateTick(h, 100);
    const records = h.records();
    const loads = records.flatMap((record) => (record.type === "load" ? [record] : []));
    expect(loads.map((load) => load.busy)).toEqual([true, false]);
    expect(blocks(records).map((block) => block.busy)).toEqual([true, false]);
  });

  test("the probe's work is bounded in a simulated hour", () => {
    const h = harness();
    const periods = h.timers.intervals.map((timer) => timer.ms);
    const fired = periods.map(() => 0);
    const next = [...periods];
    const origin = h.clock.time;
    let bytes = 0;
    h.writes.length = 0;
    const names = Array.from({ length: 50 }, (_, index) => `section-${index}`);
    const stepMs = 50;
    for (let elapsed = stepMs; elapsed <= 3_600_000; elapsed += stepMs) {
      h.clock.time = origin + elapsed;
      for (const name of names) {
        for (let call = 0; call < 5; call++) h.probe.section(name, () => undefined);
      }
      h.timers.intervals.forEach((timer, index) => {
        if ((next[index] ?? 0) <= elapsed) {
          next[index] = elapsed + (periods[index] ?? 0);
          fired[index] = (fired[index] ?? 0) + 1;
          timer.callback();
        }
      });
    }
    for (const records of h.writes) bytes += JSON.stringify(records).length;
    const [ticks = 0, flushes = 0, summaries = 0, loads = 0] = fired;
    expect(ticks).toBeLessThanOrEqual(20 * 3600);
    expect(flushes).toBeLessThanOrEqual(3600 / 5);
    expect(loads).toBeLessThanOrEqual(3600 / 5);
    expect(summaries).toBeLessThanOrEqual(3600 / 30);
    expect(h.writes.length).toBeLessThanOrEqual(3600 / 5);
    expect(bytes).toBeLessThanOrEqual(2 * 1024 * 1024);

    const busy = harness();
    const tags = Array.from(
      { length: 30 },
      (_, index) => `ipc:channel-${String(index).padStart(2, "0")}`,
    );
    for (const tag of tags) busy.probe.section(tag, () => void (busy.clock.time += 5));
    lateTick(busy, 100);
    const [block] = blocks(busy.records());
    expect(block?.sections).toHaveLength(30);
    expect(Buffer.byteLength(JSON.stringify(block))).toBeLessThanOrEqual(1024);
  });

  test("an oversized block record drops its smallest sections to stay within 1 KB", () => {
    const busy = harness();
    for (let index = 0; index < 40; index++) {
      const tag = `ipc:pi-gui:very-long-channel-name-number-${index}`;
      busy.probe.section(tag, () => void (busy.clock.time += 3 + index / 100));
    }
    lateTick(busy, 100);
    const [block] = blocks(busy.records());
    expect(block?.sections.length).toBeGreaterThan(0);
    expect(block?.sections.length).toBeLessThan(30);
    expect(Buffer.byteLength(JSON.stringify(block))).toBeLessThanOrEqual(1024);
  });

  test("start writes the start record at once", () => {
    const h = harness();
    expect(h.writes.flat().map((record) => record.type)).toEqual(["start"]);
  });

  test("every way to add and remove an ipcMain listener keeps working and is timed", () => {
    const h = harness();
    const emitter = new EventEmitter() as EventEmitter & { handle: () => void };
    emitter.handle = () => undefined;
    wrapIpcRegistrar(emitter as never, h.probe);
    const calls: string[] = [];
    const named = (name: string) =>
      function (this: unknown) {
        calls.push(this === emitter ? name : `${name}:wrong-this`);
        h.clock.time += 10;
      };
    const channel = "x:channel";

    const on = named("on");
    emitter.on(channel, on);
    emitter.emit(channel);
    emitter.removeListener(channel, on);
    emitter.emit(channel);

    for (const add of ["once", "prependListener", "prependOnceListener", "addListener"] as const) {
      const listener = named(add);
      emitter[add](channel, listener);
      emitter.removeListener(channel, listener);
      emitter.emit(channel);
      const again = named(`${add}-off`);
      emitter[add](channel, again);
      emitter.off(channel, again);
      emitter.emit(channel);
    }
    emitter.on(channel, named("all"));
    emitter.removeAllListeners(channel);
    emitter.emit(channel);

    const once = named("once-fires");
    emitter.once(channel, once);
    emitter.emit(channel);
    emitter.emit(channel);
    emitter.prependListener(channel, named("first"));
    emitter.on(channel, named("second"));
    emitter.emit(channel);

    expect(calls).toEqual(["on", "once-fires", "first", "second"]);
    h.fire("summary");
    const summary = h.records().find((record) => record.type === "summary");
    if (summary?.type !== "summary") throw new Error("no summary");
    expect(summary.sections["ipc:x:channel"]?.total).toBeGreaterThanOrEqual(40);
  });

  test("a block record stays within 1 KB even for one very long tag", () => {
    const busy = harness();
    const tag = `ipc:${"x".repeat(1_100)}`;
    busy.probe.section(tag, () => void (busy.clock.time += 120));
    lateTick(busy, 100);
    const [block] = blocks(busy.records());
    expect(block).toBeTruthy();
    expect(Buffer.byteLength(JSON.stringify(block))).toBeLessThanOrEqual(1024);
    const tagged = block?.sections.reduce((total, [, self]) => total + self, 0) ?? 0;
    expect((block?.untagged ?? 0) + tagged).toBeCloseTo(block?.delay ?? 0, 1);
  });

  test("a renderer block stays within 1 KB as saved, after main adds its window id", () => {
    const h = harness();
    const block = {
      type: "block",
      at: 1_700_000_000_123.456,
      process: "renderer",
      delay: 120,
      sections: [[`ipc:${"x".repeat(1_100)}`, 100]],
      untagged: 20,
      busy: false,
      focused: true,
    };
    // The renderer's own limit leaves this record at the edge; main then adds windowId.
    storeRendererBatch(h.probe, 12, [block]);
    const lines: string[] = [];
    const sink = new RecordingSink({
      writeAt: () => undefined,
      writeAtSync: (_position, text) => void lines.push(text),
    });
    sink.writeSync(blocks(h.records()).filter((record) => record.windowId === 12));
    const line = lines.join("").trim();
    expect(Buffer.byteLength(line)).toBeLessThanOrEqual(1024);
    const saved = JSON.parse(line) as { windowId: number; untagged: number; sections: unknown[] };
    expect(saved.windowId).toBe(12);
    expect(saved.untagged + saved.sections.length).toBeGreaterThan(0);
  });

  test("untagged time is the delay minus the kept sections after fitting (200 and 160 gives 40)", () => {
    const base = {
      type: "block" as const,
      at: 1,
      process: "main" as const,
      busy: false,
      focused: true,
    };
    const long = `ipc:${"x".repeat(1_100)}`;
    // Tagged time (240) exceeds the delay (200), so untagged was clamped to 0; dropping the
    // long section leaves 160 tagged, and 40 ms are untagged.
    const fitted = fitBlockRecord({
      ...base,
      delay: 200,
      sections: [
        ["state.push", 160],
        [long, 80],
      ],
      untagged: 0,
    });
    expect(fitted.sections).toEqual([["state.push", 160]]);
    expect(fitted.untagged).toBe(40);
  });

  test("a dropped section's time is never counted twice in untagged", () => {
    const base = {
      type: "block" as const,
      at: 1,
      process: "main" as const,
      busy: false,
      focused: true,
    };
    const long = `ipc:${"x".repeat(1_100)}`;
    const dropped = fitBlockRecord({
      ...base,
      delay: 150,
      sections: [
        ["a", 100],
        [long, 100],
      ],
      untagged: 0,
    });
    expect(dropped.sections).toEqual([["a", 100]]);
    expect(dropped.untagged).toBe(50);
    // A block that already fits is unchanged.
    const fits = { ...base, delay: 100, sections: [["a", 60]] as [string, number][], untagged: 40 };
    expect(fitBlockRecord(fits)).toEqual(fits);
  });

  test("the recording survives short writes without a gap", () => {
    const content = Buffer.alloc(200);
    const shortFs = {
      write: (
        _fd: number,
        buffer: Buffer,
        offset: number,
        length: number,
        position: number,
        done: (error: Error | null, bytes: number) => void,
      ) => {
        const bytes = Math.min(3, length);
        buffer.copy(content, position, offset, offset + bytes);
        done(null, bytes);
      },
      writeSync: (
        _fd: number,
        buffer: Buffer,
        offset: number,
        length: number,
        position: number,
      ) => {
        const bytes = Math.min(3, length);
        buffer.copy(content, position, offset, offset + bytes);
        return bytes;
      },
    };
    const directory = mkdtempSync(join(tmpdir(), "lag-probe-short-"));
    try {
      const path = join(directory, "r.jsonl");
      writeFileSync(path, "");
      const sink = new RecordingSink(fileRecordingIo(path, shortFs));
      sink.write([{ type: "start", at: 1 }]);
      sink.write([{ type: "load", at: 2 }]);
      sink.writeSync([{ type: "end", at: 3 }]);
      const lines = content
        .toString("utf8")
        .replace(/\0+$/, "")
        .trim()
        .split("\n")
        .map((line) => (JSON.parse(line) as { type: string }).type);
      expect(lines).toEqual(["start", "load", "end"]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("render spans that overlap are not counted twice", () => {
    const h = harness();
    h.probe.recordSpan("render:timeline", 1010, 1110);
    h.probe.recordSpan("render:composer", 1050, 1120);
    h.probe.recordSpan("render:app", 1000, 1130);
    h.fire("summary");
    const summary = h.records().find((record) => record.type === "summary");
    if (summary?.type !== "summary") throw new Error("no summary");
    const own = Object.values(summary.sections).reduce((total, entry) => total + entry.total, 0);
    expect(own).toBe(130);
    expect(summary.sections["render:app"]?.total).toBe(20);
    expect(summary.sections["render:timeline"]?.total).toBe(100);
  });

  test("renderer observer callbacks count toward the probe's own time", () => {
    const r = rendererHarness();
    r.renderer.onEvent({
      name: "keydown",
      duration: 150,
      startTime: 0,
      processingStart: 0,
      processingEnd: 1,
      target: {
        tagName: "DIV",
        getAttribute: () => {
          r.clock.time += 50;
          return null;
        },
      },
    });
    r.renderer.probe.shutdown();
    const summary = r.written.find((record) => record.type === "summary");
    expect(summary?.type === "summary" ? summary.probeMs : 0).toBeGreaterThanOrEqual(50);
  });

  test("a recording sink keeps order when a write is still in flight at quit", () => {
    const file: string[] = [];
    const pending: (() => void)[] = [];
    const place = (position: number, text: string) => {
      file[position] = text;
    };
    const sink = new RecordingSink({
      writeAt: (position, text, done) => pending.push(() => (place(position, text), done(null))),
      writeAtSync: place,
    });
    sink.write([{ type: "start" }]);
    sink.writeSync([{ type: "end" }]);
    pending.forEach((complete) => complete());
    const lines = file
      .filter((text) => text !== undefined)
      .join("")
      .trim()
      .split("\n")
      .map((line) => (JSON.parse(line) as { type: string }).type);
    expect(lines).toEqual(["start", "end"]);
  });

  test("a renderer batch with malformed nested values is rejected, and block busy follows the block's time", () => {
    const h = harness();
    const bad = {
      type: "summary",
      at: 1,
      process: "renderer",
      intervalMs: 1,
      sections: { "render:app": null },
      loopDelay: {},
      probeMs: 0,
      sectionCalls: 0,
    };
    expect(decodeRendererBatch([bad])).toBeUndefined();
    h.cpu.machineCpuPct = 70;
    h.cpu.appCpuPct = 10;
    h.clock.time += 5000;
    h.fire("load");
    const busyAt = h.clock.time + 100;
    h.clock.time += 5000;
    h.cpu.machineCpuPct = 20;
    h.fire("load");
    const block = {
      type: "block",
      at: busyAt,
      process: "renderer",
      delay: 120,
      sections: [],
      untagged: 120,
      busy: false,
      focused: true,
    };
    storeRendererBatch(h.probe, 3, [block]);
    const stored = blocks(h.records()).find((record) => record.windowId === 3);
    expect(stored?.busy).toBe(true);
  });

  test("old recordings are pruned and other files are kept", () => {
    const directory = mkdtempSync(join(tmpdir(), "lag-probe-prune-"));
    try {
      const base = Date.UTC(2026, 0, 1);
      const names = Array.from({ length: 25 }, (_, index) =>
        recordingFileName(base + index * 60_000, 100 + index),
      );
      for (const name of names) writeFileSync(join(directory, name), "{}\n");
      writeFileSync(join(directory, "notes.txt"), "keep me");
      const created = openRecording(directory, 999, base + 100 * 60_000);
      const remaining = readdirSync(directory).sort();
      expect(remaining).toEqual(
        [...names.slice(6), recordingFileName(base + 100 * 60_000, 999), "notes.txt"].sort(),
      );
      expect(created.endsWith(recordingFileName(base + 100 * 60_000, 999))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("a hidden window makes no blocks", () => {
    const h = rendererHarness();
    h.document.visibilityState = "hidden";
    h.document.fire();
    h.advanceAndTick(1000);
    h.advanceAndTick(1000);
    h.document.visibilityState = "visible";
    h.document.fire();
    h.advanceAndTick(1000);
    h.advanceAndTick(350);
    h.renderer.probe.shutdown();
    const found = blocks(h.written);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ process: "renderer", delay: 300 });
  });

  const recordedTargets = (testIds: string[]) => {
    const h = rendererHarness();
    for (const id of testIds) {
      h.renderer.onEvent({
        name: "click",
        duration: 150,
        startTime: 0,
        processingStart: 10,
        processingEnd: 140,
        target: { tagName: "DIV", getAttribute: () => id },
      });
    }
    h.renderer.probe.shutdown();
    return h.written
      .filter((record) => record.type === "interaction")
      .map((record) => (record as { target: string }).target);
  };

  test("a test id with a file path is recorded as its prefix", () => {
    const targets = recordedTargets([
      "diff-panel-reviewed-src/app/main.ts",
      "diff-panel-reviewed-README",
      "tree-row-a1b2c3d4",
    ]);
    expect(targets).toEqual(["diff-panel-reviewed", "diff-panel-reviewed", "tree-row"]);
    expect(targets.join(" ")).not.toMatch(/src|app|main|README|a1b2c3d4/);
  });

  test("other test ids are recorded unchanged", () => {
    const ids = ["composer", "sidebar-toggle", "timeline-pane", "workbench-tab-files"];
    expect(recordedTargets(ids)).toEqual(ids);
  });

  test("an extension workbench tab is recorded without its ids", () => {
    const id = `workbench-tab-${toolRefId({ kind: "extension", extensionId: "0123456789abcdef01234567", viewId: "private-project" })}`;
    const targets = recordedTargets([id]);
    expect(targets).toEqual(["workbench-tab-extension"]);
    expect(targets.join(" ")).not.toMatch(/0123456789abcdef01234567|private-project/);
  });

  test("a garbage collection pause delivered after a tick is not counted twice", () => {
    const h = harness();
    h.clock.time = 1_000_100;
    h.probe.section("work", () => {
      h.clock.time = 1_000_250;
    });
    h.fire("tick");
    h.probe.gcPause("minor", 1_000_150, 1_000_200);
    h.fire("summary");
    const summary = h
      .records()
      .filter((r): r is LagSummaryRecord => r.type === "summary" && r.process === "main")
      .at(-1) as LagSummaryRecord;
    expect(summary.sections["work"]?.total).toBe(150);
    expect(summary.sections["gc:minor"]?.total).toBe(0);
    expect(summary.gc).toEqual({ count: 1, total: 50, max: 50 });
  });

  test("every main summary after the first pause has a gc field", () => {
    const h = harness();
    h.fire("summary");
    h.probe.gcPause("minor", h.clock.time, h.clock.time + 3);
    h.fire("summary");
    h.fire("summary");
    h.probe.shutdown();
    const summaries = h
      .records()
      .filter((r): r is LagSummaryRecord => r.type === "summary" && r.process === "main");
    expect(summaries.length).toBeGreaterThanOrEqual(4);
    expect(summaries[0]?.gc).toBeUndefined();
    expect(summaries[1]?.gc).toEqual({ count: 1, total: 3, max: 3 });
    expect(summaries[2]?.gc).toEqual({ count: 0, total: 0, max: 0 });
    expect(summaries.at(-1)?.gc).toEqual({ count: 0, total: 0, max: 0 });
  });

  test("pauses the garbage collection observer holds at quit are counted", () => {
    const h = harness();
    let disconnected = 0;
    const observer = {
      takeRecords: () => [
        {
          entryType: "gc",
          name: "gc",
          startTime: 10,
          duration: 4,
          detail: { kind: constants.NODE_PERFORMANCE_GC_MINOR },
        },
      ],
      disconnect: () => {
        disconnected++;
      },
    };
    drainGcObserver(observer as never, h.probe);
    h.probe.shutdown();
    expect(disconnected).toBe(1);
    const last = h
      .records()
      .filter((r): r is LagSummaryRecord => r.type === "summary" && r.process === "main")
      .at(-1) as LagSummaryRecord;
    expect(last.gc).toEqual({ count: 1, total: 4, max: 4 });
    expect(Object.keys(last.sections)).toContain("gc:minor");
  });
  test("the full state copy is timed as state.copy", () => {
    const h = harness();
    const state = {
      ...createEmptyDesktopAppState(),
      workspaces: [
        { id: "ws-1", name: "one", path: "/tmp/one", sessions: [] } as unknown as WorkspaceRecord,
      ],
    };
    const clone = globalThis.structuredClone;
    try {
      globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
        h.clock.time += 40;
        return clone(value, options);
      }) as typeof structuredClone;
      setActiveLagProbe(undefined);
      const off = copyStateSharingChildren(state);
      setActiveLagProbe(h.probe);
      const on = copyStateSharingChildren(state);
      h.fire("summary");
      const summary = h
        .records()
        .find((r): r is LagSummaryRecord => r.type === "summary" && r.process === "main");
      expect(summary?.sections["state.copy"]).toMatchObject({ calls: 1, total: 40 });
      expect(off).toEqual(state);
      expect(on).toEqual(state);
    } finally {
      globalThis.structuredClone = clone;
      setActiveLagProbe(undefined);
    }
  });
});

function rendererHarness() {
  const clock = {
    time: 5_000_000,
    now() {
      return this.time;
    },
  };
  const written: LagRecord[] = [];
  const timers: (() => void)[] = [];
  const listeners: (() => void)[] = [];
  const document = {
    visibilityState: "visible",
    addEventListener: (_type: "visibilitychange", listener: () => void) =>
      void listeners.push(listener),
    fire: () => listeners.forEach((listener) => listener()),
  };
  const renderer = createRendererLagProbe({
    clock,
    timers: {
      setInterval: (callback) => {
        timers.push(callback);
        return timers.length - 1;
      },
      clearInterval() {},
    },
    sink: { write: (records) => void written.push(...records) },
    document,
  });
  renderer.probe.start();
  return {
    renderer,
    clock,
    document,
    written,
    advanceAndTick(ms: number) {
      clock.time += ms;
      timers[0]?.();
    },
  };
}
