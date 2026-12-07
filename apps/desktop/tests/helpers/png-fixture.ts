import { randomBytes } from "node:crypto";
import { createDeflate, crc32, deflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function pngChunk(type: string, body: Buffer): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

export interface PngFixtureOptions {
  readonly depth?: number;
  readonly colorType?: number;
  readonly interlace?: number;
  /** Uncompressed scanline data; by default a flat image with filter 0 on every row. */
  readonly raw?: Buffer;
  /** Compressed IDAT bytes, used instead of `raw`. */
  readonly idat?: Buffer;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** A PNG with correct chunks and CRCs; the image data is whatever the options say. */
export function makePng(width: number, height: number, options: PngFixtureOptions = {}): Buffer {
  const depth = options.depth ?? 8;
  const colorType = options.colorType ?? 6;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([depth, colorType, 0, 0, options.interlace ?? 0], 8);
  const rowBytes = 1 + Math.ceil((width * depth * (CHANNELS[colorType] ?? 4)) / 8);
  const raw = options.raw ?? Buffer.alloc(rowBytes * height, 0);
  return Buffer.concat([
    SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", options.idat ?? deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A flat white 8-bit RGBA PNG. */
export function flatPng(width: number, height: number): Buffer {
  const rowBytes = 1 + width * 4;
  const raw = Buffer.alloc(rowBytes * height, 255);
  for (let row = 0; row < height; row += 1) raw[row * rowBytes] = 0;
  return makePng(width, height, { raw });
}

/** Valid chunks and CRCs, but the first row uses the invalid filter type 5. */
export function badFilterPng(width: number, height: number): Buffer {
  const rowBytes = 1 + width * 4;
  const raw = Buffer.alloc(rowBytes * height, 0);
  raw[0] = 5;
  return makePng(width, height, { raw });
}

/** A stand-in for Electron's decoder: any PNG with a readable header becomes a fixed 4x4 PNG. */
export function stubDecodeRaster(bytes: Buffer): Buffer | undefined {
  return bytes.length >= 24 && bytes.subarray(1, 4).toString("latin1") === "PNG"
    ? flatPng(4, 4)
    : undefined;
}

/** Compresses `total` zero bytes without holding them in memory. */
export async function deflateZeros(total: number): Promise<Buffer> {
  const zeros = Buffer.alloc(1 << 20);
  const deflate = createDeflate({ level: 9 });
  const parts: Buffer[] = [];
  deflate.on("data", (part: Buffer) => parts.push(part));
  const finished = new Promise<void>((resolve) => deflate.on("end", resolve));
  let remaining = total;
  while (remaining > 0) {
    const size = Math.min(remaining, zeros.length);
    remaining -= size;
    if (!deflate.write(zeros.subarray(0, size))) {
      await new Promise<void>((resolve) => deflate.once("drain", resolve));
    }
  }
  deflate.end();
  await finished;
  return Buffer.concat(parts);
}

/** A PNG whose IHDR says `side` x `side` 16-bit RGBA and whose IDAT inflates to `extraZeros` more. */
export async function bombPng(side: number, extraZeros: number): Promise<Buffer> {
  const rowBytes = 1 + side * 8;
  return makePng(side, side, {
    depth: 16,
    idat: await deflateZeros(rowBytes * side + extraZeros),
  });
}

/** A square 8-bit RGBA PNG of random pixels, which hardly compresses. */
export function noisyPng(side: number): Buffer {
  const rowBytes = 1 + side * 4;
  const raw = randomBytes(rowBytes * side);
  for (let row = 0; row < side; row += 1) raw[row * rowBytes] = 0;
  return makePng(side, side, { raw });
}
