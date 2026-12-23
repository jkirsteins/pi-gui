import { constants, promises as fs } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import path from "node:path";
import {
  EntryKind,
  type ImageSource,
  type Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { DesktopAppState } from "../../contracts/desktop-state";
import { buildThreadSidebarModel } from "../../contracts/thread-groups";
import { iconFileVersion } from "../workspace/workspace-icons/store";
import { svgToPng } from "../workspace/workspace-icons/normalize";
import { iconVersionFromUrl } from "../../contracts/workspace-icon";
import { IMAGE_EXTENSIONS, localImagePath, sniffImageType } from "../conversation/local-images";
import {
  MAX_PLAINTEXT_BYTES,
  messageBytes,
  type PhoneProjection,
  type PhoneTranscript,
} from "./phone-projection";

export const MAX_IMAGE_BYTES = 4_194_304;

const missing = (thread: string, image: ImageSource, offset: number, attempt: number): Message => ({
  type: "image_missing",
  content: { thread, image, offset, attempt },
});

function isReferenced(transcript: PhoneTranscript, filePath: string): boolean {
  if (
    transcript.entries.some(
      (entry) =>
        (entry.kind === EntryKind.User || entry.kind === EntryKind.Assistant) &&
        entry.text.includes(filePath),
    )
  )
    return true;
  for (const sections of transcript.questions.values()) {
    if (sections.some((section) => section.markdown.includes(filePath))) return true;
  }
  return false;
}

/** One page of an image file; the signature is checked on the bytes the page holds. */
export async function readImagePage(
  handle: Pick<FileHandle, "stat" | "read">,
  offset: number,
  room: number,
): Promise<{ total: number; bytes: Buffer } | undefined> {
  const stat = await handle.stat();
  if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES || offset >= stat.size) return undefined;
  const length = Math.min(room, stat.size - offset);
  const bytes = Buffer.alloc(length);
  if (offset === 0) {
    const read = await handle.read(bytes, 0, length, 0);
    const page = bytes.subarray(0, read.bytesRead);
    return sniffImageType(page.subarray(0, 12)) ? { total: stat.size, bytes: page } : undefined;
  }
  const head = Buffer.alloc(12);
  const { bytesRead } = await handle.read(head, 0, 12, 0);
  if (!sniffImageType(head.subarray(0, bytesRead))) return undefined;
  const read = await handle.read(bytes, 0, length, offset);
  return { total: stat.size, bytes: bytes.subarray(0, read.bytesRead) };
}

/**
 * The answer to an `image_request`: a page of the image, `image_missing`, or nothing when the
 * request is not for the open thread.
 */
export async function imageMessage(
  projection: PhoneProjection | undefined,
  thread: string,
  image: ImageSource,
  offset: number,
  attempt: number,
): Promise<Message | undefined> {
  const transcript = projection?.transcript;
  if (!transcript || transcript.thread !== thread) return undefined;
  if (!Number.isInteger(offset) || offset < 0) return missing(thread, image, 0, attempt);
  const overhead = messageBytes({
    type: "image_page",
    content: { thread, image, offset, total: MAX_IMAGE_BYTES, data: "", attempt },
  });
  const room = Math.floor((MAX_PLAINTEXT_BYTES - overhead) / 4) * 3;
  if (room <= 0) return missing(thread, image, offset, attempt);

  let found: { total: number; bytes: Buffer } | undefined;
  try {
    if (image.type === "attachment") {
      const { entry, index } = image.content;
      if (!Number.isInteger(entry) || !Number.isInteger(index))
        return missing(thread, image, offset, attempt);
      const data = transcript.attachments.get(entry)?.[index];
      if (data === undefined) return missing(thread, image, offset, attempt);
      const bytes = Buffer.from(data, "base64");
      if (
        bytes.length > MAX_IMAGE_BYTES ||
        !sniffImageType(bytes.subarray(0, 12)) ||
        offset >= bytes.length
      ) {
        return missing(thread, image, offset, attempt);
      }
      found = { total: bytes.length, bytes: bytes.subarray(offset, offset + room) };
    } else if (image.type === "file") {
      const requested = image.content.path;
      if (typeof requested !== "string") return missing(thread, image, offset, attempt);
      const filePath = localImagePath(requested);
      if (
        !filePath ||
        !IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ||
        !isReferenced(transcript, requested)
      ) {
        return missing(thread, image, offset, attempt);
      }
      const handle = await fs.open(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
      try {
        found = await readImagePage(handle, offset, room);
      } finally {
        await handle.close();
      }
    } else {
      return missing(thread, image, offset, attempt);
    }
  } catch {
    return missing(thread, image, offset, attempt);
  }
  if (!found) return missing(thread, image, offset, attempt);
  return imagePage(thread, image, offset, attempt, found);
}

function imagePage(
  thread: string,
  image: ImageSource,
  offset: number,
  attempt: number,
  found: { total: number; bytes: Buffer },
): Message {
  return {
    type: "image_page",
    content: {
      thread,
      image,
      offset,
      total: found.total,
      data: found.bytes.toString("base64"),
      attempt,
    },
  };
}

/** The answer to an `image_request` for a project's icon, whether or not a thread is open. */
export async function projectIconMessage(
  state: DesktopAppState,
  thread: string,
  source: { readonly project: string; readonly icon: string },
  offset: number,
  attempt: number,
  readIcon: (
    workspaceId: string,
  ) => Promise<{ readonly bytes: Buffer; readonly contentType: string } | undefined>,
): Promise<Message> {
  const image: ImageSource = { type: "project_icon", content: source };
  const folder = buildThreadSidebarModel(state).folders.find(
    (entry) => entry.id === source.project,
  );
  if (
    !folder?.iconUrl ||
    iconVersionFromUrl(folder.iconUrl) !== source.icon ||
    !Number.isInteger(offset) ||
    offset < 0
  ) {
    return missing(thread, image, offset, attempt);
  }
  const overhead = messageBytes({
    type: "image_page",
    content: { thread, image, offset, total: MAX_IMAGE_BYTES, data: "", attempt },
  });
  const room = Math.floor((MAX_PLAINTEXT_BYTES - overhead) / 4) * 3;
  try {
    const stored = await readIcon(folder.id);
    if (!stored || iconFileVersion(folder.id, stored.bytes) !== source.icon) {
      return missing(thread, image, offset, attempt);
    }
    const bytes =
      stored.contentType === "image/svg+xml" ? await svgToPng(stored.bytes) : stored.bytes;
    if (
      !bytes ||
      room <= 0 ||
      bytes.length > MAX_IMAGE_BYTES ||
      !sniffImageType(bytes.subarray(0, 12)) ||
      offset >= bytes.length
    ) {
      return missing(thread, image, offset, attempt);
    }
    return imagePage(thread, image, offset, attempt, {
      total: bytes.length,
      bytes: bytes.subarray(offset, offset + room),
    });
  } catch {
    return missing(thread, image, offset, attempt);
  }
}
