import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { normalizeIcon } from "../../electron/workspace/workspace-icons/normalize";
import { pngSize } from "../../electron/workspace/workspace-icons/png";
import { bombPng, flatPng, makePng, stubDecodeRaster } from "../helpers/png-fixture";
import {
  WorkspaceIconStore,
  decodeWorkspaceIconsFile,
} from "../../electron/workspace/workspace-icons/store";

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

test("saved outcomes round trip and replaced icon files are removed", async () => {
  const userData = await tempDir("pi-icon-userdata-");
  const store = new WorkspaceIconStore(userData);
  await store.load();
  await store.setIcon("ws-1", { extension: "png", bytes: flatPng(8, 8) }, "a.png");
  await store.setHidden("ws-2");
  await store.setIcon("ws-1", { extension: "png", bytes: flatPng(9, 9) }, "b.png");
  expect(await readdir(join(userData, "workspace-icons"))).toHaveLength(1);

  const reopened = new WorkspaceIconStore(userData);
  await reopened.load();
  expect(reopened.get("ws-1")).toMatchObject({ status: "icon", sourcePath: "b.png" });
  expect(reopened.get("ws-2")?.status).toBe("hidden");
  await reopened.remove("ws-2");
  expect(reopened.get("ws-2")).toBeUndefined();
  expect((await reopened.readIcon("ws-1"))?.contentType).toBe("image/png");

  await reopened.setHidden("ws-1");
  expect(await readdir(join(userData, "workspace-icons"))).toHaveLength(0);
  expect(await reopened.readIcon("ws-1")).toBeUndefined();
});

test("a corrupt icon file is rejected and not overwritten", async () => {
  const userData = await tempDir("pi-icon-userdata-");
  const filePath = join(userData, "workspace-icons.json");
  await writeFile(filePath, "{ not json");
  const store = new WorkspaceIconStore(userData);
  await expect(store.load()).rejects.toThrow(/invalid/);
  await expect(store.setHidden("ws-1")).rejects.toThrow();
  expect(await readFile(filePath, "utf8")).toBe("{ not json");

  for (const invalid of [
    { version: 2, entries: {} },
    { version: 3, entries: {} },
    { version: 1, entries: {}, extra: true },
    { version: 1, entries: { a: { status: "icon", detectedAt: "x" } } },
    { version: 1, entries: { a: { status: "icon", file: "../../etc/passwd", detectedAt: "x" } } },
    { version: 1, entries: { a: { status: "none", file: "a", detectedAt: "x" } } },
  ]) {
    expect(() => decodeWorkspaceIconsFile(invalid)).toThrow(/invalid/);
  }
});

test("icon sources are normalized by kind", async () => {
  const directory = await tempDir("pi-icon-sources-");
  const decoded: Buffer[] = [];
  const options = {
    decodeRaster: (bytes: Buffer) => {
      decoded.push(bytes);
      return stubDecodeRaster(bytes);
    },
  };
  await writeFile(join(directory, "a.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(directory, "b.svg"), "<html/>");
  const icoOf = (png: Buffer) => {
    const ico = Buffer.alloc(6 + 16 + png.length);
    ico.writeUInt16LE(1, 2);
    ico.writeUInt16LE(1, 4);
    ico.writeUInt32LE(png.length, 6 + 8);
    ico.writeUInt32LE(22, 6 + 12);
    png.copy(ico, 22);
    return ico;
  };
  await writeFile(join(directory, "c.ico"), icoOf(flatPng(200, 200)));
  await writeFile(join(directory, "d.ico"), Buffer.alloc(40));
  await writeFile(join(directory, "e.png"), "not a png");
  await writeFile(join(directory, "f.ico"), icoOf(makePng(1025, 1024)));
  await writeFile(join(directory, "g.png"), makePng(1024, 1024));

  expect((await normalizeIcon(directory, "a.svg", options))?.extension).toBe("svg");
  expect(await normalizeIcon(directory, "b.svg", options)).toBeUndefined();
  const fromIco = await normalizeIcon(directory, "c.ico", options);
  expect(pngSize(fromIco!.bytes)).toEqual({ width: 4, height: 4 });
  expect(await normalizeIcon(directory, "d.ico", options)).toBeUndefined();
  expect(await normalizeIcon(directory, "e.png", options)).toBeUndefined();
  const count = decoded.length;
  expect(await normalizeIcon(directory, "f.ico", options)).toBeUndefined();
  expect(decoded).toHaveLength(count);
  expect((await normalizeIcon(directory, "g.png", options))?.extension).toBe("png");
});

function recordingDecoder(output: Buffer) {
  const calls: Buffer[] = [];
  return {
    calls,
    decodeRaster: (bytes: Buffer) => {
      calls.push(Buffer.from(bytes));
      return output;
    },
  };
}

function icoWithPng(png: Buffer): Buffer {
  const ico = Buffer.alloc(6 + 16 + png.length);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(1, 4);
  ico.writeUInt32LE(png.length, 6 + 8);
  ico.writeUInt32LE(22, 6 + 12);
  png.copy(ico, 22);
  return ico;
}

function icoWithBmpOnly(): Buffer {
  const bmp = Buffer.alloc(40 + 16 * 16 * 4);
  bmp.writeUInt32LE(40, 0);
  bmp.writeInt32LE(16, 4);
  bmp.writeInt32LE(32, 8);
  const ico = Buffer.alloc(6 + 16 + bmp.length);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(1, 4);
  ico[6] = 16;
  ico[7] = 16;
  ico.writeUInt32LE(bmp.length, 6 + 8);
  ico.writeUInt32LE(22, 6 + 12);
  bmp.copy(ico, 22);
  return ico;
}

test("ico entries are decoded only within the pixel cap", async () => {
  const directory = await tempDir("pi-icon-ico-");
  const entry = flatPng(32, 32);
  await writeFile(join(directory, "small.ico"), icoWithPng(entry));
  await writeFile(join(directory, "huge.ico"), icoWithPng(makePng(2048, 2048)));
  await writeFile(join(directory, "bmp.ico"), icoWithBmpOnly());

  const small = recordingDecoder(flatPng(16, 16));
  const icon = await normalizeIcon(directory, "small.ico", small);
  expect(icon?.extension).toBe("png");
  const size = pngSize(icon!.bytes)!;
  expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(128);
  expect(small.calls).toHaveLength(1);
  expect(small.calls[0]!.equals(entry)).toBe(true);

  for (const name of ["huge.ico", "bmp.ico"]) {
    const stub = recordingDecoder(flatPng(16, 16));
    expect(await normalizeIcon(directory, name, stub), name).toBeUndefined();
    expect(stub.calls, name).toHaveLength(0);
  }

  const tooLarge = recordingDecoder(flatPng(256, 256));
  expect(await normalizeIcon(directory, "small.ico", tooLarge)).toBeUndefined();
});

test("an icns icon is converted by sips and then decoded", async () => {
  test.skip(process.platform !== "darwin", "ICNS files are only candidates on macOS");
  const directory = await tempDir("pi-icon-icns-");
  await writeFile(join(directory, "source.png"), flatPng(512, 512));
  execFileSync("/usr/bin/sips", [
    "-s",
    "format",
    "icns",
    join(directory, "source.png"),
    "--out",
    join(directory, "icon.icns"),
  ]);
  const stub = recordingDecoder(flatPng(16, 16));
  const icon = await normalizeIcon(directory, "icon.icns", stub);
  expect(icon?.extension).toBe("png");
  const size = pngSize(icon!.bytes)!;
  expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(128);
  expect(stub.calls).toHaveLength(1);
  const decoded = pngSize(stub.calls[0]!);
  expect(decoded).toBeDefined();
  expect(Math.max(decoded!.width, decoded!.height)).toBeLessThanOrEqual(256);
});

function jpegWithSize(width: number, height: number): Buffer {
  // SOI, a minimal SOF0 frame header with the given size, EOI. Only the header is read.
  const frame = Buffer.alloc(2 + 2 + 15);
  frame.set([0xff, 0xc0], 0);
  frame.writeUInt16BE(17, 2);
  frame[4] = 8;
  frame.writeUInt16BE(height, 5);
  frame.writeUInt16BE(width, 7);
  frame[9] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), frame, Buffer.from([0xff, 0xd9])]);
}

test("large images are rejected before decoding", async () => {
  const directory = await tempDir("pi-icon-large-");
  const allowed = makePng(1024, 1024);
  await writeFile(join(directory, "huge.png"), makePng(8000, 8000));
  await writeFile(join(directory, "huge.jpg"), jpegWithSize(8000, 8000));
  await writeFile(join(directory, "bomb.png"), await bombPng(16_384, 0));
  await writeFile(join(directory, "wide.png"), makePng(1025, 1024));
  await writeFile(join(directory, "ok.png"), allowed);
  await writeFile(join(directory, "truncated.png"), makePng(8, 8).subarray(0, 24));
  await writeFile(join(directory, "truncated.jpg"), jpegWithSize(64, 64).subarray(0, 13));
  const stub = recordingDecoder(flatPng(16, 16));
  const results: Record<string, string | undefined> = {};
  for (const name of [
    "huge.png",
    "huge.jpg",
    "bomb.png",
    "wide.png",
    "truncated.png",
    "truncated.jpg",
    "ok.png",
  ]) {
    results[name] = (await normalizeIcon(directory, name, stub))?.extension;
  }
  expect(results).toEqual({
    "huge.png": undefined,
    "huge.jpg": undefined,
    "bomb.png": undefined,
    "wide.png": undefined,
    "truncated.png": undefined,
    "truncated.jpg": undefined,
    "ok.png": "png",
  });
  expect(stub.calls).toHaveLength(1);
  expect(stub.calls[0]!.equals(allowed)).toBe(true);
});

test("concurrent store changes keep metadata and icon files in agreement", async () => {
  const userData = await tempDir("pi-icon-userdata-");
  const store = new WorkspaceIconStore(userData);
  await store.load();
  await store.setIcon("a", { extension: "png", bytes: flatPng(8, 8) }, "a.png");
  await Promise.all([store.remove("a"), store.setHidden("b")]);
  expect(store.get("a")).toBeUndefined();
  expect(store.get("b")?.status).toBe("hidden");
  expect(await store.readIcon("a")).toBeUndefined();
  const saved = JSON.parse(await readFile(join(userData, "workspace-icons.json"), "utf8")) as {
    entries: Record<string, { status: string }>;
  };
  expect(saved.entries.a).toBeUndefined();
  expect(saved.entries.b?.status).toBe("hidden");
  expect(await readdir(join(userData, "workspace-icons"))).toEqual([]);
  const reopened = new WorkspaceIconStore(userData);
  await reopened.load();
  expect(reopened.get("a")).toBeUndefined();
  expect(reopened.get("b")?.status).toBe("hidden");
});
