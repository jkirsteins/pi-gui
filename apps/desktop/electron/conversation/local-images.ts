import { constants, promises as fs } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_IMAGE_SCHEME, localImageSource } from "../../contracts/local-images";

export const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

export function sniffImageType(bytes: Uint8Array): string | null {
  const startsWith = (signature: readonly number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (
    startsWith([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWith([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return "image/gif";
  }
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

/**
 * The local file path a markdown image source names, or null. Refuses every network form
 * (UNC, `\\\\?\\`, `//host`, `file://host/`) before any file system access.
 */
export function localImagePath(
  source: string,
  platform: "posix" | "win32" = process.platform === "win32" ? "win32" : "posix",
): string | null {
  try {
    let p: string;
    if (/^file:\/\//i.test(source)) {
      const url = new URL(source);
      if (url.hostname !== "" && url.hostname !== "localhost") return null;
      p = fileURLToPath(url, { windows: platform === "win32" });
    } else if (localImageSource(source) !== null) {
      p = decodeURIComponent(source);
    } else {
      return null;
    }
    if (/^[/\\]{2}/.test(p)) return null;
    const paths = path[platform];
    if (!paths.isAbsolute(p)) return null;
    if (platform === "win32" && !/^[A-Za-z]:[/\\]/.test(p)) return null;
    // On POSIX the file system resolves `..` after a symlink; folding it here could pick another file.
    return platform === "win32" ? paths.normalize(p) : p;
  } catch {
    return null;
  }
}

export async function localImageResponse(requestUrl: string): Promise<Response> {
  let source: string;
  try {
    const url = new URL(requestUrl);
    if (url.protocol !== `${LOCAL_IMAGE_SCHEME}:` || url.host !== "file") {
      return notFound();
    }
    source = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return notFound();
  }
  const filePath = localImagePath(source);
  if (!filePath || !IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
    return notFound();
  }
  let handle: FileHandle | undefined;
  try {
    // One handle for the check and the read; O_NONBLOCK keeps a FIFO from blocking the open.
    handle = await fs.open(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    if (!(await handle.stat()).isFile()) {
      await handle.close();
      return notFound();
    }
    const head = Buffer.alloc(12);
    const { bytesRead } = await handle.read(head, 0, 12, 0);
    const type = sniffImageType(head.subarray(0, bytesRead));
    if (!type) {
      await handle.close();
      return notFound();
    }
    // Send the bytes that were checked, then the rest of the same handle: a file rewritten
    // after the check cannot change what the response starts with.
    const prefix = Buffer.from(head.subarray(0, bytesRead));
    const opened = handle;
    async function* chunks() {
      try {
        yield prefix;
        yield* opened.createReadStream({ start: bytesRead, autoClose: false });
      } finally {
        await opened.close().catch(() => undefined);
      }
    }
    const body = Readable.toWeb(Readable.from(chunks())) as WebReadableStream;
    return new Response(body as unknown as ReadableStream, { headers: { "content-type": type } });
  } catch {
    await handle?.close().catch(() => undefined);
    return notFound();
  }
}
