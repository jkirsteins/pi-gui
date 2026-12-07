import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { normalizeIcon } from "../../electron/workspace/workspace-icons/normalize";
import { decodePng, encodePng, pngSize } from "../../electron/workspace/workspace-icons/png";
import {
  WorkspaceIconStore,
  decodeWorkspaceIconsFile,
} from "../../electron/workspace/workspace-icons/store";

function gradient(size: number): Buffer {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      data.set([x % 256, y % 256, 128, 255], (y * size + x) * 4);
    }
  }
  return encodePng({ width: size, height: size, data });
}

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function listing(directory: string): Promise<string[]> {
  const names = (await readdir(directory, { recursive: true })).sort();
  return Promise.all(
    names.map(async (name) => {
      const info = await stat(join(directory, name));
      const content = info.isFile()
        ? createHash("sha256")
            .update(await readFile(join(directory, name)))
            .digest("hex")
        : "";
      return `${name} ${info.size} ${info.mtimeMs} ${content}`;
    }),
  );
}

test("a raster icon is stored as a small PNG", async () => {
  const project = await tempDir("pi-icon-project-");
  const userData = await tempDir("pi-icon-userdata-");
  await mkdir(join(project, "build"));
  await writeFile(join(project, "build", "icon.png"), gradient(1024));
  const before = await listing(project);

  const icon = await normalizeIcon(join(project, "build", "icon.png"));
  expect(icon?.extension).toBe("png");
  const store = new WorkspaceIconStore(userData);
  await store.load();
  await store.setIcon("ws-1", icon!, "build/icon.png");

  const entry = store.get("ws-1");
  expect(entry?.status).toBe("icon");
  const stored = await readFile(join(userData, "workspace-icons", entry!.file!));
  const size = pngSize(stored);
  expect(size).toBeDefined();
  expect(size!.width).toBeLessThanOrEqual(128);
  expect(size!.height).toBeLessThanOrEqual(128);
  expect(Math.max(size!.width, size!.height)).toBe(128);
  expect(await listing(project)).toEqual(before);
});

test("saved outcomes round trip and replaced icon files are removed", async () => {
  const userData = await tempDir("pi-icon-userdata-");
  const store = new WorkspaceIconStore(userData);
  await store.load();
  await store.setIcon("ws-1", { extension: "png", bytes: gradient(8) }, "a.png");
  await store.setNone("ws-2");
  await store.setIcon("ws-1", { extension: "png", bytes: gradient(9) }, "b.png");
  expect(await readdir(join(userData, "workspace-icons"))).toHaveLength(1);

  const reopened = new WorkspaceIconStore(userData);
  await reopened.load();
  expect(reopened.get("ws-1")).toMatchObject({ status: "icon", sourcePath: "b.png" });
  expect(reopened.get("ws-2")?.status).toBe("none");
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
  await expect(store.setNone("ws-1")).rejects.toThrow();
  expect(await readFile(filePath, "utf8")).toBe("{ not json");

  for (const invalid of [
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
  await writeFile(join(directory, "a.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(directory, "b.svg"), "<html/>");
  const png = gradient(200);
  const ico = Buffer.alloc(6 + 16 + png.length);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(1, 4);
  ico.writeUInt32LE(png.length, 6 + 8);
  ico.writeUInt32LE(22, 6 + 12);
  png.copy(ico, 22);
  await writeFile(join(directory, "c.ico"), ico);
  await writeFile(join(directory, "d.ico"), Buffer.alloc(40));
  await writeFile(join(directory, "e.png"), "not a png");

  expect((await normalizeIcon(join(directory, "a.svg")))?.extension).toBe("svg");
  expect(await normalizeIcon(join(directory, "b.svg"))).toBeUndefined();
  const fromIco = await normalizeIcon(join(directory, "c.ico"));
  expect(pngSize(fromIco!.bytes)).toEqual({ width: 128, height: 128 });
  expect(await normalizeIcon(join(directory, "d.ico"))).toBeUndefined();
  expect(await normalizeIcon(join(directory, "e.png"))).toBeUndefined();
});

test("the PNG decoder reads palette and gray images", async () => {
  const chunk = (type: string, body: Buffer) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, "latin1");
    body.copy(out, 8);
    return out; // the decoder does not verify checksums
  };
  const build = (colorType: number, depth: number, rows: number[][], extra: Buffer[] = []) => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(rows[0]!.length * (depth === 8 ? 1 : 8 / depth), 0);
    header.writeUInt32BE(rows.length, 4);
    header[8] = depth;
    header[9] = colorType;
    const raw = Buffer.from(rows.flatMap((row) => [0, ...row]));
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      ...extra,
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  };
  const palette = build(
    3,
    8,
    [[0, 1]],
    [chunk("PLTE", Buffer.from([255, 0, 0, 0, 255, 0])), chunk("tRNS", Buffer.from([128]))],
  );
  expect(Array.from(decodePng(palette)!.data)).toEqual([255, 0, 0, 128, 0, 255, 0, 255]);
  const gray = build(0, 1, [[0b10100000]]);
  expect(Array.from(decodePng(gray)!.data).slice(0, 8)).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
});
