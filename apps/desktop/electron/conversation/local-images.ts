import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_IMAGE_SCHEME } from "../../contracts/local-images";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

function sniffImageType(bytes: Uint8Array): string | null {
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

function sourceToPath(source: string): string | null {
  try {
    if (source.toLowerCase().startsWith("file://")) {
      return fileURLToPath(source);
    }
    if (source.startsWith("/") && !source.startsWith("//")) {
      return decodeURIComponent(source);
    }
  } catch {
    return null;
  }
  return null;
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
  const filePath = sourceToPath(source);
  if (!filePath || !path.isAbsolute(filePath)) {
    return notFound();
  }
  if (!IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
    return notFound();
  }
  try {
    if (!(await fs.stat(filePath)).isFile()) {
      return notFound();
    }
    const bytes = await fs.readFile(filePath);
    const type = sniffImageType(bytes);
    if (!type) {
      return notFound();
    }
    return new Response(new Uint8Array(bytes), { headers: { "content-type": type } });
  } catch {
    return notFound();
  }
}
