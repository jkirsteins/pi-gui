import os from "node:os";
import { join } from "node:path";
import {
  constants,
  monitorEventLoopDelay,
  performance,
  PerformanceObserver,
  type PerformanceEntry,
} from "node:perf_hooks";
import { app, BrowserWindow, powerMonitor } from "electron";
import { setActiveLagProbe, getActiveLagProbe } from "./lag-probe-active";
import {
  createLagProbe,
  storeRendererBatch,
  type LagProbe,
  type LagProbeCpu,
} from "./lag-probe-core";
import { RecordingSink, fileRecordingIo, openRecording } from "./lag-probe-files";
import type { LagRecord } from "./lag-probe-format";
import { LAG_PROBE_ARGUMENT, LAG_PROBE_INTERVAL_ARGUMENT_PREFIX } from "../../contracts/lag-probe";

interface CpuTotals {
  readonly idle: number;
  readonly total: number;
}

function cpuTotals(): CpuTotals {
  let idle = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

const clampPct = (value: number) => Math.min(100, Math.max(0, value));

function createCpuReader(): LagProbeCpu {
  let previous: CpuTotals = { idle: 0, total: 0 };
  return {
    read() {
      const now = cpuTotals();
      const total = now.total - previous.total;
      const machineCpuPct =
        total > 0 ? clampPct((1 - (now.idle - previous.idle) / total) * 100) : 0;
      previous = now;
      const cores = os.cpus().length;
      const appCpuPct = clampPct(
        app.getAppMetrics().reduce((sum, metric) => sum + metric.cpu.percentCPUUsage, 0) / cores,
      );
      return { load1: os.loadavg()[0] ?? 0, cores, machineCpuPct, appCpuPct };
    },
  };
}

function gcKindName(kind: number | undefined): string {
  switch (kind) {
    case constants.NODE_PERFORMANCE_GC_MINOR:
      return "minor";
    case constants.NODE_PERFORMANCE_GC_MAJOR:
      return "major";
    case constants.NODE_PERFORMANCE_GC_INCREMENTAL:
      return "incremental";
    case constants.NODE_PERFORMANCE_GC_WEAKCB:
      return "weakcb";
    default:
      return "other";
  }
}

function recordGcEntries(probe: LagProbe, entries: readonly PerformanceEntry[]): void {
  for (const entry of entries) {
    const start = performance.timeOrigin + entry.startTime;
    const kind = (entry as unknown as { detail?: { kind?: number } }).detail?.kind;
    probe.gcPause(gcKindName(kind), start, start + entry.duration);
  }
}

/** Takes the pauses the observer holds but has not delivered, then stops it. */
export function drainGcObserver(
  observer: Pick<PerformanceObserver, "takeRecords" | "disconnect">,
  probe: LagProbe,
): void {
  probe.measure(() => recordGcEntries(probe, observer.takeRecords()));
  observer.disconnect();
}

export function isAppTestMode(env: NodeJS.ProcessEnv): boolean {
  return env.PI_APP_TEST_MODE === "foreground" || env.PI_APP_TEST_MODE === "background";
}

function testIntervalMs(): number | undefined {
  if (!isAppTestMode(process.env)) return undefined;
  const value = Number(process.env.PI_APP_TEST_LAG_PROBE_INTERVAL_MS);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function startupBlockMs(env: NodeJS.ProcessEnv): number {
  if (!isAppTestMode(env)) return 0;
  const ms = Number(env.PI_APP_TEST_STARTUP_BLOCK_MS);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** Test mode only: busy-waits PI_APP_TEST_STARTUP_BLOCK_MS so a core test gets a startup block. */
export function blockStartupForTest(): void {
  const ms = startupBlockMs(process.env);
  if (ms === 0) return;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // Hold main inside the startup section.
  }
}

/** Starts the probe when `PI_GUI_LAG_PROBE=1`; call once, before the app store is created. */
export function startLagProbe(): LagProbe | undefined {
  if (process.env.PI_GUI_LAG_PROBE !== "1" || getActiveLagProbe()) return getActiveLagProbe();
  const clock = { now: () => performance.timeOrigin + performance.now() };
  const path = openRecording(join(app.getPath("userData"), "lag-probe"), process.pid, Date.now());
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  loopDelay.enable();
  const interval = testIntervalMs();
  const probe = createLagProbe({
    enabled: true,
    process: "main",
    clock,
    timers: {
      setInterval: (callback, ms) => {
        const handle = setInterval(callback, ms);
        handle.unref();
        return handle;
      },
      clearInterval: (handle) => clearInterval(handle as NodeJS.Timeout),
    },
    sink: new RecordingSink(fileRecordingIo(path), (error) =>
      console.error("[lag-probe] write failed", error),
    ),
    cpu: createCpuReader(),
    ...(interval
      ? { intervals: { flushMs: interval, loadMs: interval, summaryMs: interval } }
      : {}),
    isFocused: () => BrowserWindow.getAllWindows().some((window) => window.isFocused()),
    loopDelay: () => {
      const toMs = (ns: number) => (Number.isFinite(ns) ? ns / 1e6 : 0);
      const p50 = toMs(loopDelay.percentile(50));
      const p99 = Math.max(p50, toMs(loopDelay.percentile(99)));
      const max = Math.max(p99, toMs(loopDelay.max));
      loopDelay.reset();
      return { p50, p99, max };
    },
    startInfo: {
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? "",
      platform: process.platform,
      cores: os.cpus().length,
      pid: process.pid,
      processStartAt: process.getCreationTime() ?? performance.timeOrigin,
    },
  });
  setActiveLagProbe(probe);
  probe.start();
  const gcObserver = new PerformanceObserver((list) =>
    probe.measure(() => recordGcEntries(probe, list.getEntries())),
  );
  gcObserver.observe({ entryTypes: ["gc"] });
  app
    .whenReady()
    .then(() => {
      powerMonitor.on("suspend", () => probe.suspend());
      powerMonitor.on("resume", () => probe.resume());
    })
    .catch((error: unknown) => console.error("[lag-probe] power monitor failed", error));
  app.on("will-quit", () => {
    loopDelay.disable();
    drainGcObserver(gcObserver, probe);
    probe.shutdown();
  });
  return probe;
}

/** Window arguments that tell a preload to run the renderer probe. */
export function lagProbeWindowArguments(): string[] {
  if (!getActiveLagProbe()) return [];
  const interval = testIntervalMs();
  return [
    LAG_PROBE_ARGUMENT,
    ...(interval ? [`${LAG_PROBE_INTERVAL_ARGUMENT_PREFIX}${interval}`] : []),
  ];
}

/** Stores a renderer batch with its window id; a malformed batch is dropped. */
export function ingestRendererBatch(windowId: number, raw: unknown): void {
  const probe = getActiveLagProbe();
  if (probe) storeRendererBatch(probe, windowId, raw);
}
