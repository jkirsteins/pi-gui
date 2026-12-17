import { constants, promises as fs } from "node:fs";
import path from "node:path";
import type {
  ImageSource,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { IMAGE_EXTENSIONS, localImagePath, sniffImageType } from "../conversation/local-images";
import {
  MAX_PLAINTEXT_BYTES,
  messageBytes,
  type PhoneProjection,
  type PhoneTranscript,
} from "./phone-projection";

export const MAX_IMAGE_BYTES = 4_194_304;

const missing = (thread: string, image: ImageSource): Message => ({
  type: "image_missing",
  content: { thread, image },
});

function isReferenced(transcript: PhoneTranscript, filePath: string): boolean {
  if (transcript.entries.some((entry) => entry.text.includes(filePath))) return true;
  for (const sections of transcript.questions.values()) {
    if (sections.some((section) => section.markdown.includes(filePath))) return true;
  }
  return false;
}

async function readFile(
  filePath: string,
  offset: number,
  room: number,
): Promise<{ total: number; bytes: Buffer } | undefined> {
  const handle = await fs.open(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) return undefined;
    const head = Buffer.alloc(12);
    const { bytesRead } = await handle.read(head, 0, 12, 0);
    if (!sniffImageType(head.subarray(0, bytesRead)) || offset >= stat.size) return undefined;
    const length = Math.min(room, stat.size - offset);
    const bytes = Buffer.alloc(length);
    const read = await handle.read(bytes, 0, length, offset);
    return { total: stat.size, bytes: bytes.subarray(0, read.bytesRead) };
  } finally {
    await handle.close();
  }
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
): Promise<Message | undefined> {
  const transcript = projection?.transcript;
  if (!transcript || transcript.thread !== thread) return undefined;
  if (!Number.isInteger(offset) || offset < 0) return missing(thread, image);
  const overhead = messageBytes({
    type: "image_page",
    content: { thread, image, offset, total: MAX_IMAGE_BYTES, data: "" },
  });
  const room = Math.floor((MAX_PLAINTEXT_BYTES - overhead) / 4) * 3;
  if (room <= 0) return missing(thread, image);

  let found: { total: number; bytes: Buffer } | undefined;
  try {
    if (image.type === "attachment") {
      const { entry, index } = image.content;
      if (!Number.isInteger(entry) || !Number.isInteger(index)) return missing(thread, image);
      const data = transcript.attachments.get(entry)?.[index];
      if (data === undefined) return missing(thread, image);
      const bytes = Buffer.from(data, "base64");
      if (
        bytes.length > MAX_IMAGE_BYTES ||
        !sniffImageType(bytes.subarray(0, 12)) ||
        offset >= bytes.length
      ) {
        return missing(thread, image);
      }
      found = { total: bytes.length, bytes: bytes.subarray(offset, offset + room) };
    } else {
      const requested = image.content.path;
      if (typeof requested !== "string") return missing(thread, image);
      const filePath = localImagePath(requested);
      if (
        !filePath ||
        !IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ||
        !isReferenced(transcript, requested)
      ) {
        return missing(thread, image);
      }
      found = await readFile(filePath, offset, room);
    }
  } catch {
    return missing(thread, image);
  }
  if (!found) return missing(thread, image);
  return {
    type: "image_page",
    content: { thread, image, offset, total: found.total, data: found.bytes.toString("base64") },
  };
}
