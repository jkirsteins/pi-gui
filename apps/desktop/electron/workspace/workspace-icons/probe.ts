import { monitorEventLoopDelay } from "node:perf_hooks";
import { decodeWithElectron } from "./electron-raster";
import { normalizeIconBytes } from "./normalize";
import { pngSize } from "./png";

export interface NormalizeProbeResult {
  readonly maxDelayMs: number;
  /** How long normalizing itself ran on main, and how long the probe waited for a quiet loop. */
  readonly normalizeMs: number;
  readonly quietWaitMs: number;
  /** Wall time of the measured window and CPU time the whole process used in it, to tell a
   * stalled process (little CPU) from main-thread work when a delay is high. */
  readonly windowMs: number;
  readonly processCpuMs: number;
  readonly rssGrowthMb: number;
  readonly icon: {
    readonly extension: string;
    readonly width: number;
    readonly height: number;
  } | null;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Waits until other main-process work (app startup, state sync) has settled: a 100 ms window in
 * which no event-loop delay reaches 20 ms. Without this the measurement below would also count
 * work that has nothing to do with normalizing. Gives up after 10 s and measures anyway.
 */
async function waitForQuietMainLoop(): Promise<number> {
  const started = performance.now();
  while (performance.now() - started < 10_000) {
    const window = monitorEventLoopDelay({ resolution: 5 });
    window.enable();
    await pause(100);
    window.disable();
    if (window.max / 1e6 < 20) break;
  }
  return performance.now() - started;
}

/** Test hook: runs the production normalization on bytes and reports how long it blocked main. */
export async function probeNormalizeIcon(
  base64: string,
  extension: string,
): Promise<NormalizeProbeResult> {
  const bytes = Buffer.from(base64, "base64");
  const quietWaitMs = await waitForQuietMainLoop();
  const cpuBefore = process.cpuUsage();
  const wallBefore = performance.now();
  const histogram = monitorEventLoopDelay({ resolution: 5 });
  const rssBefore = process.memoryUsage().rss;
  histogram.enable();
  await pause(20);
  const started = performance.now();
  const icon = normalizeIconBytes(bytes, extension, { decodeRaster: decodeWithElectron });
  const normalizeMs = performance.now() - started;
  await pause(30);
  histogram.disable();
  const cpu = process.cpuUsage(cpuBefore);
  const windowMs = performance.now() - wallBefore;
  const size = icon?.extension === "png" ? pngSize(icon.bytes) : undefined;
  return {
    maxDelayMs: histogram.max / 1e6,
    normalizeMs,
    quietWaitMs,
    windowMs,
    processCpuMs: (cpu.user + cpu.system) / 1000,
    rssGrowthMb: (process.memoryUsage().rss - rssBefore) / 1024 / 1024,
    icon: icon
      ? { extension: icon.extension, width: size?.width ?? 0, height: size?.height ?? 0 }
      : null,
  };
}
