import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { decodePng, encodePng, fitWithin, isPng } from "./png";

const execFileAsync = promisify(execFile);

export const ICON_MAX_PIXELS = 128;
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;

export interface NormalizedIcon {
  readonly extension: "png" | "svg";
  readonly bytes: Buffer;
}

export interface NormalizeIconOptions {
  /** Decodes formats the built-in PNG decoder cannot (JPEG, unusual PNGs) to PNG bytes. */
  readonly rasterFallback?: (bytes: Buffer, maxPixels: number) => Buffer | undefined;
}

/** Turns a candidate image into the stored form: a PNG of at most 128x128, or an SVG kept as is. */
export async function normalizeIcon(
  filePath: string,
  options: NormalizeIconOptions = {},
): Promise<NormalizedIcon | undefined> {
  try {
    const info = await stat(filePath);
    if (!info.isFile() || info.size === 0 || info.size > MAX_SOURCE_BYTES) return undefined;
    const extension = extname(filePath).toLowerCase().slice(1);
    if (extension === "icns") return await normalizeIcns(filePath, options);
    return normalizeIconBytes(await readFile(filePath), extension, options);
  } catch {
    return undefined;
  }
}

/** An SVG document needs an opening tag and a closing one (or to be self-closing). */
export function looksLikeSvg(bytes: Buffer): boolean {
  const head = bytes.toString("utf8", 0, Math.min(bytes.length, 64 * 1024));
  return /<svg[\s>]/i.test(head) && (/<\/svg\s*>/i.test(head) || /<svg\b[^>]*\/>/i.test(head));
}

/** Like `normalizeIcon`, for image bytes that are not in a file (an icon inlined in HTML). */
export function normalizeIconBytes(
  bytes: Buffer,
  extension: string,
  options: NormalizeIconOptions = {},
): NormalizedIcon | undefined {
  try {
    if (bytes.length === 0 || bytes.length > MAX_SOURCE_BYTES) return undefined;
    if (extension === "svg") {
      return looksLikeSvg(bytes) ? { extension: "svg", bytes } : undefined;
    }
    if (extension === "ico") return normalizeRaster(largestPngInIco(bytes), options);
    return normalizeRaster(bytes, options);
  } catch {
    return undefined;
  }
}

function normalizeRaster(
  bytes: Buffer | undefined,
  options: NormalizeIconOptions,
): NormalizedIcon | undefined {
  if (!bytes) return undefined;
  const decoded = isPng(bytes) ? decodePng(bytes) : undefined;
  if (decoded) return { extension: "png", bytes: encodePng(fitWithin(decoded, ICON_MAX_PIXELS)) };
  const converted = options.rasterFallback?.(bytes, ICON_MAX_PIXELS);
  if (!converted) return undefined;
  const reDecoded = decodePng(converted);
  return reDecoded
    ? { extension: "png", bytes: encodePng(fitWithin(reDecoded, ICON_MAX_PIXELS)) }
    : undefined;
}

/** The largest PNG-encoded entry of an ICO file; BMP-only files yield undefined. */
function largestPngInIco(bytes: Buffer): Buffer | undefined {
  if (bytes.length < 6 || bytes.readUInt16LE(0) !== 0 || bytes.readUInt16LE(2) !== 1) {
    return undefined;
  }
  let best: { readonly pixels: number; readonly data: Buffer } | undefined;
  for (let index = 0; index < bytes.readUInt16LE(4); index += 1) {
    const entry = 6 + index * 16;
    if (entry + 16 > bytes.length) break;
    const size = bytes.readUInt32LE(entry + 8);
    const offset = bytes.readUInt32LE(entry + 12);
    const data = bytes.subarray(offset, offset + size);
    if (data.length !== size || !isPng(data)) continue;
    const pixels = (bytes[entry]! || 256) * (bytes[entry + 1]! || 256);
    if (!best || pixels > best.pixels) best = { pixels, data };
  }
  return best?.data;
}

async function normalizeIcns(
  filePath: string,
  options: NormalizeIconOptions,
): Promise<NormalizedIcon | undefined> {
  if (process.platform !== "darwin") return undefined;
  const directory = await mkdtemp(join(tmpdir(), "pi-gui-icns-"));
  try {
    const output = join(directory, "icon.png");
    await execFileAsync(
      "/usr/bin/sips",
      ["-s", "format", "png", "-Z", String(ICON_MAX_PIXELS * 2), filePath, "--out", output],
      { timeout: 10_000 },
    );
    return normalizeRaster(await readFile(output), options);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
