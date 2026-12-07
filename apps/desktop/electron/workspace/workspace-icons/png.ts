import { deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  /** width * height * 4 bytes, non-premultiplied. */
  readonly data: Uint8Array;
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && SIGNATURE.equals(bytes.subarray(0, 8));
}

/** Dimensions from the IHDR chunk, or undefined when the bytes are not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (!isPng(bytes) || bytes.length < 24) return undefined;
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.readUInt32BE(16), height: view.readUInt32BE(20) };
}

/**
 * Decodes the common PNG forms (every color type, 1 to 16 bits, not interlaced). Returns
 * undefined for anything else so the caller can use another decoder.
 */
export function decodePng(bytes: Uint8Array): RgbaImage | undefined {
  if (!isPng(bytes)) return undefined;
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let header: { width: number; height: number; depth: number; colorType: number } | undefined;
  let palette: Buffer | undefined;
  let paletteAlpha: Buffer | undefined;
  const parts: Buffer[] = [];
  for (let offset = 8; offset + 8 <= buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("latin1", offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (body.length !== length) return undefined;
    offset += 12 + length;
    if (type === "IHDR") {
      if (length !== 13 || body[12] !== 0) return undefined;
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        depth: body[8]!,
        colorType: body[9]!,
      };
    } else if (type === "PLTE") palette = body;
    else if (type === "tRNS") paletteAlpha = body;
    else if (type === "IDAT") parts.push(body);
    else if (type === "IEND") break;
  }
  if (!header || parts.length === 0) return undefined;
  const { width, height, depth, colorType } = header;
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number | undefined>)[
    colorType
  ];
  if (!channels || width < 1 || height < 1 || width * height > 64_000_000) return undefined;
  if (![1, 2, 4, 8, 16].includes(depth)) return undefined;
  if (colorType === 3 && (!palette || depth === 16)) return undefined;

  const bitsPerPixel = channels * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const bytesPerPixel = Math.max(1, bitsPerPixel >> 3);
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(parts));
  } catch {
    return undefined;
  }
  if (raw.length < (stride + 1) * height) return undefined;

  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = rows.subarray(y * stride, (y + 1) * stride);
    const prior = y > 0 ? rows.subarray((y - 1) * stride, y * stride) : undefined;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= bytesPerPixel ? out[x - bytesPerPixel]! : 0;
      const up = prior ? prior[x]! : 0;
      const upLeft = prior && x >= bytesPerPixel ? prior[x - bytesPerPixel]! : 0;
      let predictor: number;
      if (filter === 0) predictor = 0;
      else if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = (left + up) >> 1;
      else if (filter === 4) predictor = paeth(left, up, upLeft);
      else return undefined;
      out[x] = (line[x]! + predictor) & 0xff;
    }
  }

  const data = new Uint8Array(width * height * 4);
  const max = (1 << Math.min(depth, 8)) - 1;
  const sample = (y: number, index: number): number => {
    if (depth === 16) return rows[y * stride + index * 2]!;
    if (depth === 8) return rows[y * stride + index]!;
    const bit = index * depth;
    const value = (rows[y * stride + (bit >> 3)]! >> (8 - depth - (bit & 7))) & max;
    return colorType === 3 ? value : Math.round((value * 255) / max);
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4;
      if (colorType === 3) {
        const entry = sample(y, x);
        data[target] = palette![entry * 3] ?? 0;
        data[target + 1] = palette![entry * 3 + 1] ?? 0;
        data[target + 2] = palette![entry * 3 + 2] ?? 0;
        data[target + 3] = paletteAlpha?.[entry] ?? 255;
      } else if (colorType === 0 || colorType === 4) {
        const gray = sample(y, x * channels);
        data[target] = data[target + 1] = data[target + 2] = gray;
        data[target + 3] = colorType === 4 ? sample(y, x * channels + 1) : 255;
      } else {
        data[target] = sample(y, x * channels);
        data[target + 1] = sample(y, x * channels + 1);
        data[target + 2] = sample(y, x * channels + 2);
        data[target + 3] = colorType === 6 ? sample(y, x * channels + 3) : 255;
      }
    }
  }
  return { width, height, data };
}

/** Area-averages the image down to fit inside `limit` pixels on both sides. */
export function fitWithin(image: RgbaImage, limit: number): RgbaImage {
  if (image.width <= limit && image.height <= limit) return image;
  const scale = limit / Math.max(image.width, image.height);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor((y * image.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * image.height) / height));
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor((x * image.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * image.width) / width));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const at = (sy * image.width + sx) * 4;
          const alpha = image.data[at + 3]!;
          r += image.data[at]! * alpha;
          g += image.data[at + 1]! * alpha;
          b += image.data[at + 2]! * alpha;
          a += alpha;
        }
      }
      const count = (y1 - y0) * (x1 - x0);
      const target = (y * width + x) * 4;
      if (a > 0) {
        data[target] = Math.round(r / a);
        data[target + 1] = Math.round(g / a);
        data[target + 2] = Math.round(b / a);
      }
      data[target + 3] = Math.round(a / count);
    }
  }
  return { width, height, data };
}

export function encodePng(image: RgbaImage): Buffer {
  const stride = image.width * 4;
  const raw = Buffer.alloc((stride + 1) * image.height);
  for (let y = 0; y < image.height; y += 1) {
    Buffer.from(image.data.buffer, image.data.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type: string, body: Buffer): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Checks the chunk structure only: IHDR first with sane values, an IDAT, IEND last, every CRC. */
export function isPngStructureValid(bytes: Uint8Array): boolean {
  if (!isPng(bytes)) return false;
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let first = true;
  let header: { width: number; height: number; depth: number; colorType: number; adam7: boolean };
  const data: Buffer[] = [];
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > buffer.length) return false;
    const type = buffer.toString("latin1", offset + 4, offset + 8);
    if (crc32(buffer.subarray(offset + 4, offset + 8 + length)) !== buffer.readUInt32BE(end - 4)) {
      return false;
    }
    if (first) {
      if (type !== "IHDR" || length !== 13) return false;
      const width = buffer.readUInt32BE(offset + 8);
      const height = buffer.readUInt32BE(offset + 12);
      const depth = buffer[offset + 16]!;
      const colorType = buffer[offset + 17]!;
      if (width < 1 || height < 1 || width > 16_384 || height > 16_384) return false;
      if (![1, 2, 4, 8, 16].includes(depth) || ![0, 2, 3, 4, 6].includes(colorType)) return false;
      if (buffer[offset + 18] !== 0 || buffer[offset + 19] !== 0 || buffer[offset + 20]! > 1) {
        return false;
      }
      header = { width, height, depth, colorType, adam7: buffer[offset + 20] === 1 };
      first = false;
    } else if (type === "IDAT") {
      data.push(buffer.subarray(offset + 8, offset + 8 + length));
    } else if (type === "IEND") {
      return length === 0 && imageDataFits(header!, Buffer.concat(data));
    }
    offset = end;
  }
  return false;
}

/** True when the IDAT bytes inflate to exactly the size the header's dimensions call for. */
function imageDataFits(
  header: { width: number; height: number; depth: number; colorType: number; adam7: boolean },
  compressed: Buffer,
): boolean {
  if (compressed.length === 0) return false;
  const bitsPerPixel = header.depth * ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.colorType] ?? 1);
  const passes = header.adam7
    ? [
        [0, 0, 8, 8],
        [4, 0, 8, 8],
        [0, 4, 4, 8],
        [2, 0, 4, 4],
        [0, 2, 2, 4],
        [1, 0, 2, 2],
        [0, 1, 1, 2],
      ]
    : [[0, 0, 1, 1]];
  let expected = 0;
  for (const [x, y, dx, dy] of passes) {
    const width = Math.ceil((header.width - x!) / dx!);
    const height = Math.ceil((header.height - y!) / dy!);
    if (width > 0 && height > 0) expected += height * (1 + Math.ceil((width * bitsPerPixel) / 8));
  }
  try {
    return inflateSync(compressed, { maxOutputLength: expected + 1 }).length === expected;
  } catch {
    return false;
  }
}
