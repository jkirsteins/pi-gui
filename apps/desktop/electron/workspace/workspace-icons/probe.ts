import { monitorEventLoopDelay } from "node:perf_hooks";
import { decodeWithElectron } from "./electron-raster";
import { normalizeIconBytes } from "./normalize";
import { pngSize } from "./png";

export interface NormalizeProbeResult {
  readonly maxDelayMs: number;
  readonly rssGrowthMb: number;
  readonly icon: {
    readonly extension: string;
    readonly width: number;
    readonly height: number;
  } | null;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Test hook: runs the production normalization on bytes and reports how long it blocked main. */
export async function probeNormalizeIcon(
  base64: string,
  extension: string,
): Promise<NormalizeProbeResult> {
  const bytes = Buffer.from(base64, "base64");
  const histogram = monitorEventLoopDelay({ resolution: 5 });
  const rssBefore = process.memoryUsage().rss;
  histogram.enable();
  await pause(20);
  const icon = normalizeIconBytes(bytes, extension, { decodeRaster: decodeWithElectron });
  await pause(30);
  histogram.disable();
  const size = icon?.extension === "png" ? pngSize(icon.bytes) : undefined;
  return {
    maxDelayMs: histogram.max / 1e6,
    rssGrowthMb: (process.memoryUsage().rss - rssBefore) / 1024 / 1024,
    icon: icon
      ? { extension: icon.extension, width: size?.width ?? 0, height: size?.height ?? 0 }
      : null,
  };
}
