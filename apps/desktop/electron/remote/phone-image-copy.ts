import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rm, writeFile, type FileHandle } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { sniffImageType } from "../conversation/local-images";

const run = promisify(execFile);
const SIPS = "/usr/bin/sips";
/** The native width of the largest iPhone. */
const SHORT_SIDE = 1320;
const TIMEOUT_MS = 10_000;
const KEPT_COPIES = 8;
const MAX_PNG_CHUNKS = 1000;

/** The bytes of an image from `position`, at most `length` of them. */
export type ImageBytes = (position: number, length: number) => Promise<Buffer>;

export async function isAnimated(type: string, read: ImageBytes): Promise<boolean> {
  if (type === "image/gif") return true;
  if (type === "image/webp") {
    const head = await read(12, 9);
    return head.toString("latin1", 0, 4) === "VP8X" && ((head[8] ?? 0) & 0x02) !== 0;
  }
  if (type !== "image/png") return false;
  let position = 8;
  for (let chunk = 0; chunk < MAX_PNG_CHUNKS; chunk += 1) {
    const header = await read(position, 8);
    if (header.length < 8) return false;
    const name = header.toString("latin1", 4, 8);
    if (name === "acTL") return true;
    if (name === "IDAT") return false;
    position += header.readUInt32BE(0) + 12;
  }
  // Not known after 1000 chunks: the original goes.
  return true;
}

/** `sips` reads only this private copy, so what it converts is what was checked. */
async function writeCheckedSource(
  input: string,
  source: FileHandle | Buffer,
  timeoutMs: number,
): Promise<void> {
  if (Buffer.isBuffer(source)) {
    await writeFile(input, source);
  } else {
    // Not `AbortSignal.timeout`: its timer does not keep the process alive.
    const stop = new AbortController();
    const timer = setTimeout(
      () => stop.abort(new Error("the copy source took too long")),
      timeoutMs,
    );
    try {
      await pipeline(
        source.createReadStream({ start: 0, autoClose: false }),
        createWriteStream(input, { flags: "wx" }),
        { signal: stop.signal },
      );
    } finally {
      clearTimeout(timer);
    }
  }
  const handle = await open(input, "r");
  try {
    const read: ImageBytes = async (position, length) => {
      const bytes = Buffer.alloc(length);
      const { bytesRead } = await handle.read(bytes, 0, length, position);
      return bytes.subarray(0, bytesRead);
    };
    const type = sniffImageType(await read(0, 12));
    if (!type || (await isAnimated(type, read))) {
      throw new Error("the copy source is not a still image");
    }
  } finally {
    await handle.close();
  }
}

/** A HEIC copy with a short side of at most 1320 pixels, made by `sips`; macOS only. */
async function heicCopy(source: FileHandle | Buffer, timeoutMs: number): Promise<Buffer> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "pi-phone-copy-"));
  try {
    const input = path.join(folder, "source");
    await writeCheckedSource(input, source, timeoutMs);
    const { stdout } = await run(SIPS, ["-g", "pixelWidth", "-g", "pixelHeight", input], {
      timeout: timeoutMs,
    });
    const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
    const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
    if (!width || !height) throw new Error("sips reported no size");
    const resample =
      Math.min(width, height) <= SHORT_SIDE
        ? []
        : [width <= height ? "--resampleWidth" : "--resampleHeight", String(SHORT_SIDE)];
    const output = path.join(folder, "copy.heic");
    await run(
      SIPS,
      ["-s", "format", "heic", "-s", "formatOptions", "75", ...resample, input, "--out", output],
      { timeout: timeoutMs },
    );
    return await readFile(output);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** The last copies of one phone, in memory. `undefined` means the original goes. */
export class PhoneImageCopies {
  private readonly kept = new Map<string, Promise<Buffer | undefined>>();

  constructor(private readonly timeoutMs = TIMEOUT_MS) {}

  get(key: string, source: FileHandle | Buffer, size: number): Promise<Buffer | undefined> {
    let copy = this.kept.get(key);
    if (copy) {
      this.kept.delete(key);
    } else {
      copy = heicCopy(source, this.timeoutMs).then(
        (bytes) => (bytes.length < size ? bytes : undefined),
        (error: unknown) => {
          console.error("[phone] image copy failed", error);
          return undefined;
        },
      );
    }
    this.kept.set(key, copy);
    if (this.kept.size > KEPT_COPIES) {
      const oldest = this.kept.keys().next().value;
      if (oldest !== undefined) this.kept.delete(oldest);
    }
    return copy;
  }
}
