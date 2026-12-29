import { execFileSync } from "node:child_process";
import { mkdtemp, open, readFile, rename, rm, writeFile, type FileHandle } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { deflateSync, crc32 } from "node:zlib";
import { expect, test } from "@playwright/test";
import type {
  ImageSource,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { isAnimated, PhoneImageCopies } from "../../electron/remote/phone-image-copy";
import { PhoneView } from "../../electron/remote/phone-view";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const SIPS = "/usr/bin/sips";

function chunk(name: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(name, 4, "latin1");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/** Text-like shapes: rows of dark blocks of pseudo-random widths. */
function pngImage(
  width: number,
  height: number,
  options: { alpha?: boolean; noise?: boolean; animated?: boolean } = {},
): Buffer {
  const channels = options.alpha ? 4 : 3;
  const raw = Buffer.alloc((width * channels + 1) * height);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * channels + 1) + 1;
    for (let x = 0; x < width; x += 1) {
      const at = row + x * channels;
      const value = options.noise
        ? random() % 256
        : Math.floor(y / 12) % 2 === 0 && (Math.floor(x / 7) * 31 + Math.floor(y / 12)) % 5 < 3
          ? (x % 7) * 20 + (y % 12) * 3
          : 240 + (random() % 16);
      raw.fill(value, at, at + 3);
      if (options.alpha) raw[at + 3] = x < width / 2 ? 0 : 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = options.alpha ? 6 : 2;
  const frames = Buffer.alloc(8);
  frames.writeUInt32BE(1, 0);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    ...(options.animated ? [chunk("acTL", frames)] : []),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Replaces the JPEG's JFIF and EXIF blocks with an EXIF block that only has the orientation. */
function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.from([
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(body.length + 2, 2);
  let rest = 2;
  while (jpeg[rest] === 0xff && (jpeg[rest + 1] === 0xe0 || jpeg[rest + 1] === 0xe1)) {
    rest += 2 + jpeg.readUInt16BE(rest + 2);
  }
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(rest)]);
}

const filled = (size: number, head: Buffer): Buffer => {
  const bytes = Buffer.alloc(size, 5);
  head.copy(bytes);
  return bytes;
};

/** The EXIF orientation of a file; `sips -g` does not report it. */
function orientationOf(bytes: Buffer): number | undefined {
  // The TIFF header after its marker; a HEIC file also has "Exif" as an item type.
  const found = /Exif\0\0(MM\0\*|II\*\0)/.exec(bytes.toString("latin1"));
  if (!found) return undefined;
  const tiff = found.index + 6;
  const little = found[1]?.startsWith("II") === true;
  const u16 = (at: number) => (little ? bytes.readUInt16LE(at) : bytes.readUInt16BE(at));
  const ifd = tiff + (little ? bytes.readUInt32LE(tiff + 4) : bytes.readUInt32BE(tiff + 4));
  for (let entry = 0; entry < u16(ifd); entry += 1) {
    const at = ifd + 2 + entry * 12;
    if (u16(at) === 0x0112) return u16(at + 8);
  }
  return undefined;
}

const animatedWebp = (): Buffer => {
  const head = Buffer.alloc(30);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(120_000 - 8, 4);
  head.write("WEBPVP8X", 8, "latin1");
  head.writeUInt32LE(10, 16);
  head[20] = 0x02;
  return filled(120_000, head);
};

const sipsValue = (file: string, property: string): string =>
  new RegExp(`${property}: (\\S+)`).exec(
    execFileSync(SIPS, ["-g", property, file], { encoding: "utf8" }),
  )?.[1] ?? "";

test("still images go as smaller copies and animated images go unchanged", async () => {
  test.setTimeout(180_000);
  const folder = await mkdtemp(path.join(os.tmpdir(), "phone-copy-"));
  try {
    const mac = process.platform === "darwin";
    const file = (name: string) => path.join(folder, name);
    // The JPEG sources are made by sips where it exists; elsewhere they are stand-ins.
    const jpeg = async (name: string, png: Buffer, quality: number): Promise<Buffer> => {
      if (!mac) return filled(150_000, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
      await writeFile(file("source.png"), png);
      execFileSync(SIPS, [
        "-s",
        "format",
        "jpeg",
        "-s",
        "formatOptions",
        String(quality),
        file("source.png"),
        "--out",
        file(name),
      ]);
      return readFile(file(name));
    };
    const originals: Record<string, Buffer> = {
      "text.png": pngImage(3024, 1898),
      "turned.jpg": withOrientation(
        await jpeg("turned.jpg", pngImage(2000, 1500, { noise: true }), 80),
        6,
      ),
      "clear.png": pngImage(800, 600, { alpha: true, noise: true }),
      "moving.gif": filled(120_000, Buffer.from("GIF89a")),
      "moving.webp": animatedWebp(),
      "moving.png": pngImage(400, 400, { noise: true, animated: true }),
      "small.png": filled(20_000, pngImage(4, 4)),
      "noise.jpg": await jpeg("noise.jpg", pngImage(1800, 1200, { noise: true }), 5),
    };
    for (const [name, bytes] of Object.entries(originals)) {
      if (name !== "small.png") expect(bytes.length, name).toBeGreaterThan(100_000);
      await writeFile(file(name), bytes);
    }

    const time = fakeClock();
    const fake = fakeHost(stateOf([session("t", "T")]), time.at);
    fake.transcripts.set("ws:t", [
      {
        kind: "message",
        id: "m",
        createdAt: "2026-09-21T12:00:00.000Z",
        role: "assistant",
        text: Object.keys(originals)
          .map((name) => `![x](${file(name)})`)
          .join("\n"),
      } as unknown as TranscriptMessage,
    ]);
    const view = new PhoneView({ ...fake.host, phoneVersion: 18 }, time.clock);
    view.receive({ type: "subscribe", content: { thread: "ws:t" } });
    await new Promise((resolve) => setImmediate(resolve));

    let attempt = 0;
    const page = async (image: ImageSource, offset: number) => {
      const before = fake.sent.length;
      attempt += 1;
      view.receive({
        type: "image_request",
        content: { thread: "ws:t", image, offset, attempt, large: true },
      });
      const found = () =>
        fake.sent.slice(before).find((entry) => entry.message.type.startsWith("image_"));
      await expect
        .poll(
          () => {
            time.advanceTo(time.at() + 100);
            return found();
          },
          { timeout: 30_000 },
        )
        .toBeDefined();
      const answer = (found() as { message: Message }).message;
      if (answer.type !== "image_page") throw new Error(`expected a page, got ${answer.type}`);
      return answer.content;
    };
    const fetched: Record<string, Buffer> = {};
    for (const name of Object.keys(originals)) {
      const image: ImageSource = { type: "file", content: { path: file(name) } };
      const parts: Buffer[] = [];
      let offset = 0;
      for (;;) {
        const answer = await page(image, offset);
        const bytes = Buffer.from(answer.data, "base64");
        parts.push(bytes);
        offset += bytes.length;
        if (offset >= answer.total) break;
      }
      fetched[name] = Buffer.concat(parts);
    }

    const copied = mac ? ["text.png", "turned.jpg", "clear.png"] : [];
    for (const [name, bytes] of Object.entries(originals)) {
      if (copied.includes(name)) continue;
      expect(fetched[name]?.equals(bytes), name).toBe(true);
    }
    for (const name of copied) {
      const copy = fetched[name] as Buffer;
      expect(copy.length, name).toBeLessThan((originals[name] as Buffer).length);
      await writeFile(file(`${name}.heic`), copy);
      expect(sipsValue(file(`${name}.heic`), "format"), name).toBe("heic");
    }
    if (mac) {
      expect(sipsValue(file("text.png.heic"), "pixelWidth")).toBe("2103");
      expect(sipsValue(file("text.png.heic"), "pixelHeight")).toBe("1320");
      const turned = ["pixelWidth", "pixelHeight"].map((key) =>
        Number(sipsValue(file("turned.jpg.heic"), key)),
      );
      expect(Math.min(...turned)).toBe(1320);
      expect(orientationOf(fetched["turned.jpg"] as Buffer)).toBe(6);
      expect(sipsValue(file("clear.png.heic"), "pixelWidth")).toBe("800");
      expect(sipsValue(file("clear.png.heic"), "pixelHeight")).toBe("600");
      expect(sipsValue(file("clear.png.heic"), "hasAlpha")).toBe("yes");
    }
    view.dispose();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a copy is made from the file that was checked, and only while it is an image", async () => {
  test.skip(process.platform !== "darwin", "copies are made by sips");
  test.setTimeout(120_000);
  const folder = await mkdtemp(path.join(os.tmpdir(), "phone-copy-"));
  try {
    const file = (name: string) => path.join(folder, name);
    await writeFile(file("small.png"), pngImage(200, 100));
    execFileSync(SIPS, ["-s", "format", "tiff", file("small.png"), "--out", file("small.tiff")]);
    const tiff = await readFile(file("small.tiff"));
    const bytes = pngImage(3000, 2000, { noise: true });
    const copies = new PhoneImageCopies();

    await writeFile(file("a.png"), bytes);
    const replaced = await open(file("a.png"), "r");
    try {
      await rename(file("small.tiff"), file("a.png"));
      const copy = await copies.get("k1", replaced, bytes.length);
      expect(copy).toBeDefined();
      await writeFile(file("copy.heic"), copy as Buffer);
      expect(sipsValue(file("copy.heic"), "pixelWidth")).toBe("1980");
      expect(sipsValue(file("copy.heic"), "pixelHeight")).toBe("1320");
    } finally {
      await replaced.close();
    }

    await writeFile(file("c.png"), bytes);
    const overwritten = await open(file("c.png"), "r");
    try {
      await writeFile(file("c.png"), tiff);
      expect(await copies.get("k2", overwritten, bytes.length)).toBeUndefined();
    } finally {
      await overwritten.close();
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a PNG with acTL after more than 1000 chunks counts as animated", async () => {
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.alloc(13)),
    ...Array.from({ length: 1001 }, () => chunk("tEXt", Buffer.alloc(4))),
    chunk("acTL", Buffer.alloc(8)),
    chunk("IDAT", Buffer.alloc(1)),
  ]);
  const read = async (position: number, length: number) =>
    bytes.subarray(position, position + length);
  expect(await isAnimated("image/png", read)).toBe(true);
});

test("a copy whose source does not finish in time gives the original", async () => {
  const stalled = {
    createReadStream: () => new Readable({ read() {} }),
  } as unknown as FileHandle;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve("still copying"), 3000);
  });
  try {
    const copy = new PhoneImageCopies(200).get("k", stalled, 1_000_000);
    expect(await Promise.race([copy, late])).toBeUndefined();
  } finally {
    clearTimeout(timer);
  }
});
