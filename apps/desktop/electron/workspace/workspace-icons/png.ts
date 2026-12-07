import { crc32 } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && SIGNATURE.equals(bytes.subarray(0, 8));
}

/** Dimensions from the IHDR chunk, or undefined when the bytes are not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (!isPng(bytes) || bytes.length < 24) return undefined;
  if (Buffer.from(bytes.subarray(12, 16)).toString("latin1") !== "IHDR") return undefined;
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.readUInt32BE(16), height: view.readUInt32BE(20) };
}

/**
 * Checks the chunk structure only, without decompressing anything: signature, IHDR first with
 * sane values, every chunk complete with a correct CRC, a non-empty IDAT and IEND last.
 */
export function isPngStructureValid(bytes: Uint8Array): boolean {
  if (!isPng(bytes)) return false;
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let first = true;
  let sawData = false;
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
      first = false;
    } else if (type === "IDAT") {
      sawData ||= length > 0;
    } else if (type === "IEND") {
      return length === 0 && sawData;
    }
    offset = end;
  }
  return false;
}
