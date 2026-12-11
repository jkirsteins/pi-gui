import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { promises as fsPromises, writeFileSync } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { mkdtemp, mkdir, open, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { localImageName, localImageSource, localImageUrl } from "../../contracts/local-images";
import { localImagePath, localImageResponse } from "../../electron/conversation/local-images";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(16, 1),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16, 2)]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(16, 3)]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
  Buffer.alloc(16, 4),
]);

test("main serves a local file only when it is an image", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "local-images-"));
  const file = async (name: string, bytes: Buffer) => {
    const filePath = path.join(dir, name);
    await writeFile(filePath, bytes);
    return filePath;
  };
  const png = await file("a.png", PNG);
  const jpg = await file("b.JPG", JPEG);
  const gif = await file("c.gif", GIF);
  const webp = await file("d.webp", WEBP);
  const spaced = await file("with space.png", PNG);
  const fake = await file("fake.png", Buffer.from("not an image at all"));
  const realTxt = await file("real.txt", PNG);
  await mkdir(path.join(dir, "dir.png"));

  const ok: Array<[string, Buffer, string]> = [
    [png, PNG, "image/png"],
    [jpg, JPEG, "image/jpeg"],
    [gif, GIF, "image/gif"],
    [webp, WEBP, "image/webp"],
    [pathToFileURL(png).href, PNG, "image/png"],
    [encodeURI(spaced), PNG, "image/png"],
  ];
  for (const [source, bytes, type] of ok) {
    const response = await localImageResponse(localImageUrl(source));
    expect(response.status, source).toBe(200);
    expect(response.headers.get("content-type"), source).toBe(type);
    expect(Buffer.from(await response.arrayBuffer()).equals(bytes), source).toBe(true);
  }

  for (const source of [
    fake,
    realTxt,
    path.join(dir, "gone.png"),
    path.join(dir, "dir.png"),
    "rel/a.png",
    "//host/a.png",
  ]) {
    const response = await localImageResponse(localImageUrl(source));
    expect(response.status, source).toBe(404);
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.includes(PNG), source).toBe(false);
    expect(body.toString()).toBe("Not found");
  }

  if (process.platform !== "win32") {
    const pipe = path.join(dir, "pipe.png");
    execFileSync("mkfifo", [pipe]);
    const pipeResponse = await localImageResponse(localImageUrl(pipe));
    expect(pipeResponse.status).toBe(404);
    expect(await pipeResponse.text()).toBe("Not found");

    const huge = path.join(dir, "huge.png");
    const handle = await open(huge, "w");
    await handle.write(PNG.subarray(0, 8));
    await handle.truncate(3 * 1024 ** 3);
    await handle.close();
    const hugeResponse = await localImageResponse(localImageUrl(huge));
    expect(hugeResponse.status).toBe(200);
    expect(hugeResponse.headers.get("content-type")).toBe("image/png");
    const reader = hugeResponse.body!.getReader();
    const first = await reader.read();
    expect(Buffer.from(first.value!).subarray(0, 8).equals(PNG.subarray(0, 8))).toBe(true);
    await reader.cancel();
  }
});

test("local image sources map to local paths and names", () => {
  for (const source of ["/a.png", "file:///a.png", "C:/a.png", "C:\\a.png"]) {
    expect(localImageSource(source), source).toBe(source);
  }
  for (const source of [
    "//srv/a.png",
    "\\\\srv\\a.png",
    "/\\srv\\a.png",
    "http://h/a.png",
    "rel/a.png",
  ]) {
    expect(localImageSource(source), source).toBeNull();
  }

  const win: Array<[string, string | null]> = [
    ["C:/Users/a.png", "C:\\Users\\a.png"],
    ["file:///C:/Users/a.png", "C:\\Users\\a.png"],
    ["file://localhost/C:/a.png", "C:\\a.png"],
    ["file://srv/share/a.png", null],
    ["/%2Fsrv/a.png", null],
    ["/\\srv\\a.png", null],
    ["\\\\?\\C:\\a.png", null],
    ["/a.png", null],
  ];
  for (const [source, expected] of win) {
    expect(localImagePath(source, "win32"), source).toBe(expected);
  }
  const posix: Array<[string, string | null]> = [
    ["/tmp/a%20b.png", "/tmp/a b.png"],
    ["file:///tmp/a%20b.png", "/tmp/a b.png"],
    ["file://localhost/tmp/a.png", "/tmp/a.png"],
    ["/tmp/alias/../a.png", "/tmp/alias/../a.png"],
    ["file://srv/a.png", null],
    ["/%2Fsrv/a.png", null],
  ];
  for (const [source, expected] of posix) {
    expect(localImagePath(source, "posix"), source).toBe(expected);
  }

  expect(localImageName("file:///tmp/Mockup%20%231.png")).toBe("Mockup #1.png");
  expect(localImageName("/tmp/a%3Fb.png")).toBe("a?b.png");
  expect(localImageName("/tmp/a#b.png")).toBe("a#b.png");
  expect(localImageName("/tmp/a%5Cb.png")).toBe("a\\b.png");
  expect(localImageName("C:\\shots\\one.png")).toBe("one.png");
});

test("a file rewritten after its signature check is served with the checked prefix", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "local-images-swap-"));
  const swap = path.join(dir, "swap.png");
  await writeFile(swap, PNG);
  const realOpen = fsPromises.open;
  fsPromises.open = (async (...args: Parameters<typeof realOpen>) => {
    const handle: FileHandle = await realOpen(...args);
    if (String(args[0]).endsWith("swap.png")) {
      const realRead = handle.read.bind(handle) as (...readArgs: unknown[]) => Promise<unknown>;
      (handle as { read: unknown }).read = async (...readArgs: unknown[]) => {
        const result = await realRead(...readArgs);
        writeFileSync(swap, "REPLACED-TEXT-REPLACED-TEXT");
        return result;
      };
    }
    return handle;
  }) as typeof realOpen;
  try {
    const response = await localImageResponse(localImageUrl(swap));
    expect(response.status).toBe(200);
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.subarray(0, 8).equals(PNG.subarray(0, 8))).toBe(true);
  } finally {
    fsPromises.open = realOpen;
  }
});
