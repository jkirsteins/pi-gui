import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { normalizeIcon } from "../../electron/workspace/workspace-icons/normalize";
import { pngSize } from "../../electron/workspace/workspace-icons/png";
import { flatPng, makePng, stubDecodeRaster } from "../helpers/png-fixture";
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
  await store.setNone("ws-2");
  await store.setIcon("ws-1", { extension: "png", bytes: flatPng(9, 9) }, "b.png");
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

  expect((await normalizeIcon(join(directory, "a.svg"), options))?.extension).toBe("svg");
  expect(await normalizeIcon(join(directory, "b.svg"), options)).toBeUndefined();
  const fromIco = await normalizeIcon(join(directory, "c.ico"), options);
  expect(pngSize(fromIco!.bytes)).toEqual({ width: 4, height: 4 });
  expect(await normalizeIcon(join(directory, "d.ico"), options)).toBeUndefined();
  expect(await normalizeIcon(join(directory, "e.png"), options)).toBeUndefined();
  const count = decoded.length;
  expect(await normalizeIcon(join(directory, "f.ico"), options)).toBeUndefined();
  expect(decoded).toHaveLength(count);
  expect((await normalizeIcon(join(directory, "g.png"), options))?.extension).toBe("png");
});
