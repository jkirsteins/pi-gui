import { appendFile } from "node:fs/promises";
import { appendFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { app, BrowserWindow, powerMonitor } from "electron";
import { setActiveLagProbe, getActiveLagProbe } from "./lag-probe-active";
import {
  createLagProbe,
  type LagProbe,
  type LagProbeCpu,
  type LagProbeSink,
} from "./lag-probe-core";
import { openRecording } from "./lag-probe-files";
import { decodeRendererBatch, type LagRecord } from "./lag-probe-format";
import { LAG_PROBE_ARGUMENT, LAG_PROBE_INTERVAL_ARGUMENT_PREFIX } from "../../contracts/lag-probe";

const serialize = (records: readonly LagRecord[]) =>
  records.map((record) => `${JSON.stringify(record)}\n`).join("");

/** Appends asynchronously every flush, and synchronously once at shutdown. */
class RecordingSink implements LagProbeSink {
  private queued = "";
  private writing = false;

  constructor(private readonly path: string) {}

  write(records: readonly LagRecord[]): void {
    this.queued += serialize(records);
    this.drain();
  }

  writeSync(records: readonly LagRecord[]): void {
    const text = this.queued + serialize(records);
    this.queued = "";
    appendFileSync(this.path, text);
  }

  private drain(): void {
    if (this.writing || this.queued === "") return;
    const text = this.queued;
    this.queued = "";
    this.writing = true;
    appendFile(this.path, text)
      .catch((error: unknown) => console.error("[lag-probe] write failed", error))
      .finally(() => {
        this.writing = false;
        this.drain();
      });
  }
}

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

function testIntervalMs(): number | undefined {
  if (!process.env.PI_APP_TEST_MODE) return undefined;
  const value = Number(process.env.PI_APP_TEST_LAG_PROBE_INTERVAL_MS);
  return Number.isFinite(value) && value > 0 ? value : undefined;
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
    sink: new RecordingSink(path),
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
    },
  });
  setActiveLagProbe(probe);
  probe.start();
  app
    .whenReady()
    .then(() => {
      powerMonitor.on("suspend", () => probe.suspend());
      powerMonitor.on("resume", () => probe.resume());
    })
    .catch((error: unknown) => console.error("[lag-probe] power monitor failed", error));
  app.on("will-quit", () => {
    loopDelay.disable();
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
  const records = decodeRendererBatch(raw);
  if (!probe || !records) return;
  const busy = probe.currentBusy();
  for (const record of records) {
    probe.add(record.type === "block" ? { ...record, windowId, busy } : { ...record, windowId });
  }
}
