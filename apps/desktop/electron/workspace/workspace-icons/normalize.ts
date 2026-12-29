import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { realpath } from "node:fs/promises";
import { promisify } from "node:util";
import { readProjectFile } from "./contained-file";
import { isPng, pngSize } from "./png";

const execFileAsync = promisify(execFile);

export const ICON_MAX_PIXELS = 128;
/** The largest raster image that is decoded, by the size its header declares (1024x1024). */
export const ICON_MAX_SOURCE_PIXELS = 1024 * 1024;
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const MAX_SVG_BYTES = 1024 * 1024;

export interface NormalizedIcon {
  readonly extension: "png" | "svg";
  readonly bytes: Buffer;
}

export interface NormalizeIconOptions {
  /** Decodes an image and returns it as PNG bytes fitted within `maxSide` pixels per side. */
  readonly decodeRaster: (bytes: Buffer, maxSide: number) => Buffer | undefined;
  /** Replaces reading the project file; tests use it to simulate read errors. */
  readonly readFile?: (path: string) => Promise<Buffer | undefined>;
}

/** Turns a candidate image into the stored form: a PNG of at most 128x128, or an SVG kept as is. */
export async function normalizeIcon(
  projectPath: string,
  relativePath: string,
  options: NormalizeIconOptions,
): Promise<NormalizedIcon | undefined> {
  try {
    const extension = extname(relativePath).toLowerCase().slice(1);
    const projectReal = await realpath(projectPath);
    const limit = extension === "svg" ? MAX_SVG_BYTES : MAX_SOURCE_BYTES;
    const bytes = options.readFile
      ? await options.readFile(join(projectReal, relativePath))
      : await readProjectFile(projectReal, relativePath, limit);
    if (!bytes) return undefined;
    if (extension === "icns") return await normalizeIcns(bytes, options);
    return normalizeIconBytes(bytes, extension, options);
  } catch {
    // An unreadable candidate is simply not usable; the owner tries the next one.
    return undefined;
  }
}

/** True when the text contains an `<svg` tag; the content is not otherwise checked. */
export function containsSvgTag(bytes: Buffer): boolean {
  return /<svg[\s>/]/i.test(bytes.toString("utf8"));
}

/** Like `normalizeIcon`, for image bytes that are not in a file (an icon inlined in HTML). */
export function normalizeIconBytes(
  bytes: Buffer,
  extension: string,
  options: NormalizeIconOptions,
): NormalizedIcon | undefined {
  try {
    if (bytes.length === 0 || bytes.length > MAX_SOURCE_BYTES) return undefined;
    if (extension === "svg") {
      return bytes.length <= MAX_SVG_BYTES && containsSvgTag(bytes)
        ? { extension: "svg", bytes }
        : undefined;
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
  const size = isPng(bytes) ? pngSize(bytes) : jpegSize(bytes);
  if (!size || size.width < 1 || size.height < 1) return undefined;
  if (size.width * size.height > ICON_MAX_SOURCE_PIXELS) return undefined;
  let decoded: Buffer | undefined;
  try {
    decoded = options.decodeRaster(bytes, ICON_MAX_PIXELS);
  } catch {
    return undefined;
  }
  const out = decoded && isPng(decoded) ? pngSize(decoded) : undefined;
  if (!decoded || !out || out.width > ICON_MAX_PIXELS || out.height > ICON_MAX_PIXELS) {
    return undefined;
  }
  return { extension: "png", bytes: decoded };
}

/** The pixel size from the first JPEG frame header (SOF0 to SOF15), without decoding. */
function jpegSize(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return undefined;
    const marker = bytes[offset + 1]!;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = bytes.readUInt16BE(offset + 2);
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      // The whole frame header must be there, not only the size fields.
      if (length < 8 || offset + 2 + length > bytes.length) return undefined;
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    if (marker === 0xd9 || marker === 0xda || length < 2) return undefined;
    offset += 2 + length;
  }
  return undefined;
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

/** An SVG as a PNG of at most 128 pixels per side, for a viewer that cannot draw SVG. Only on macOS. */
export async function svgToPng(bytes: Buffer): Promise<Buffer | undefined> {
  if (process.platform !== "darwin") return undefined;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "pi-gui-svg-"));
    const input = join(directory, "input.svg");
    await writeFile(input, bytes);
    const output = join(directory, "icon.png");
    const probe = await execFileAsync(
      "/usr/bin/sips",
      ["-g", "pixelWidth", "-g", "pixelHeight", input],
      { timeout: 10_000 },
    );
    const width = Number(/pixelWidth:\s*([\d.]+)/.exec(probe.stdout)?.[1]);
    const height = Number(/pixelHeight:\s*([\d.]+)/.exec(probe.stdout)?.[1]);
    if (!(width > 0 && height > 0) || !Number.isFinite(width + height)) return undefined;
    await execFileAsync(
      "/usr/bin/sips",
      [
        "-s",
        "format",
        "png",
        ...(Math.max(width, height) > ICON_MAX_PIXELS ? ["-Z", String(ICON_MAX_PIXELS)] : []),
        input,
        "--out",
        output,
      ],
      { timeout: 10_000 },
    );
    return await readFile(output);
  } catch {
    return undefined;
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

async function normalizeIcns(
  bytes: Buffer,
  options: NormalizeIconOptions,
): Promise<NormalizedIcon | undefined> {
  if (process.platform !== "darwin") return undefined;
  const directory = await mkdtemp(join(tmpdir(), "pi-gui-icns-"));
  try {
    const input = join(directory, "input.icns");
    await writeFile(input, bytes);
    const output = join(directory, "icon.png");
    await execFileAsync(
      "/usr/bin/sips",
      ["-s", "format", "png", "-Z", String(ICON_MAX_PIXELS * 2), input, "--out", output],
      { timeout: 10_000 },
    );
    return normalizeRaster(await readFile(output), options);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
