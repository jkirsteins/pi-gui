import { expect, test } from "@playwright/test";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { localImageUrl } from "../../contracts/local-images";
import { localImageResponse } from "../../electron/conversation/local-images";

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
});
