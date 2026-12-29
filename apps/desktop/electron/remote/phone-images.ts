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
import { isAnimated, type ImageBytes, type PhoneImageCopies } from "./phone-image-copy";

export const MAX_IMAGE_BYTES = 4_194_304;
/** The first protocol version with copies, large images and several page requests at once. */
export const LARGE_IMAGES_SINCE_VERSION = 18;
/** `offset` and `total` are 32-bit numbers. */
const MAX_WIRE_BYTES = 0xffff_ffff;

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
  if (!stat.isFile() || offset >= stat.size) return undefined;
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

async function withImageFile<T>(
  filePath: string,
  use: (handle: FileHandle) => Promise<T>,
): Promise<T> {
  const handle = await fs.open(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    return await use(handle);
  } finally {
    await handle.close();
  }
}

/** The image as it goes to the phone, before any page of it is read. */
interface OutgoingImage {
  readonly total: number;
  page(offset: number, room: number): Promise<{ total: number; bytes: Buffer } | undefined>;
}

const held = (total: number, bytes: Buffer): OutgoingImage => ({
  total,
  page: async (offset, room) =>
    offset < bytes.length ? { total, bytes: bytes.subarray(offset, offset + room) } : undefined,
});

export interface PhoneImageRequest {
  /** The protocol version of the phone's session. */
  readonly version: number;
  /** Whether the request asks for the pages of an image over `MAX_IMAGE_BYTES`. */
  readonly large: boolean;
  readonly copies: PhoneImageCopies;
}

/** A copy is made for a still image that does not fit one page. */
async function phoneCopy(
  key: string,
  source: FileHandle | Buffer,
  size: number,
  read: ImageBytes,
  room: number,
  { version, copies }: PhoneImageRequest,
): Promise<Buffer | undefined> {
  if (version < LARGE_IMAGES_SINCE_VERSION || process.platform !== "darwin" || size <= room) {
    return undefined;
  }
  const type = sniffImageType(await read(0, 12));
  if (!type || (await isAnimated(type, read))) return undefined;
  return copies.get(key, source, size);
}

async function outgoingImage(
  transcript: PhoneTranscript,
  thread: string,
  image: ImageSource,
  room: number,
  request: PhoneImageRequest,
): Promise<OutgoingImage | undefined> {
  if (image.type === "attachment") {
    const { entry, index } = image.content;
    if (!Number.isInteger(entry) || !Number.isInteger(index)) return undefined;
    const data = transcript.attachments.get(entry)?.[index];
    if (data === undefined) return undefined;
    const bytes = Buffer.from(data, "base64");
    if (!sniffImageType(bytes.subarray(0, 12))) return undefined;
    const copy = await phoneCopy(
      JSON.stringify([thread, entry, index, bytes.length]),
      bytes,
      bytes.length,
      async (position, length) => bytes.subarray(position, position + length),
      room,
      request,
    );
    return held((copy ?? bytes).length, copy ?? bytes);
  }
  if (image.type !== "file") return undefined;
  const requested = image.content.path;
  if (typeof requested !== "string") return undefined;
  const filePath = localImagePath(requested);
  if (
    !filePath ||
    !IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ||
    !isReferenced(transcript, requested)
  ) {
    return undefined;
  }
  return withImageFile(filePath, async (handle) => {
    const stat = await handle.stat();
    if (!stat.isFile()) return undefined;
    const read: ImageBytes = async (position, length) => {
      const bytes = Buffer.alloc(length);
      const { bytesRead } = await handle.read(bytes, 0, length, position);
      return bytes.subarray(0, bytesRead);
    };
    if (!sniffImageType(await read(0, 12))) return undefined;
    const copy = await phoneCopy(
      JSON.stringify([filePath, stat.mtimeMs, stat.size]),
      handle,
      stat.size,
      read,
      room,
      request,
    );
    if (copy) return held(copy.length, copy);
    return {
      total: stat.size,
      page: (offset: number, length: number) =>
        withImageFile(filePath, (again) => readImagePage(again, offset, length)),
    };
  });
}

/** Reads one answer when it is its turn to go out. */
export type ImageAnswer = () => Promise<Message>;

/**
 * Prepares the answer to an `image_request`: a page of the image, `image_missing`, or nothing
 * when the request is not for the open thread. A copy is made here, the page is read later.
 */
export async function imageAnswer(
  projection: PhoneProjection | undefined,
  thread: string,
  image: ImageSource,
  offset: number,
  attempt: number,
  request: PhoneImageRequest,
): Promise<ImageAnswer | undefined> {
  const transcript = projection?.transcript;
  if (!transcript || transcript.thread !== thread) return undefined;
  const refuse = (at: number): ImageAnswer => {
    return async () => missing(thread, image, at, attempt);
  };
  if (!Number.isInteger(offset) || offset < 0) return refuse(0);
  const room = pageRoom(thread, image);
  if (room <= 0) return refuse(offset);
  let outgoing: OutgoingImage | undefined;
  try {
    outgoing = await outgoingImage(transcript, thread, image, room, request);
  } catch {
    return refuse(offset);
  }
  if (!outgoing || outgoing.total > MAX_WIRE_BYTES || offset >= outgoing.total) {
    return refuse(offset);
  }
  const { total } = outgoing;
  if (total > MAX_IMAGE_BYTES) {
    if (request.version < LARGE_IMAGES_SINCE_VERSION) return refuse(offset);
    if (!request.large) {
      if (offset !== 0) return refuse(offset);
      return async () => imagePage(thread, image, 0, attempt, { total, bytes: Buffer.alloc(0) });
    }
  }
  const found = outgoing;
  return async () => {
    try {
      const page = await found.page(offset, room);
      return page && page.total === total
        ? imagePage(thread, image, offset, attempt, page)
        : missing(thread, image, offset, attempt);
    } catch {
      return missing(thread, image, offset, attempt);
    }
  };
}

/** The bytes per page: the same for every page of one image, whatever its numbers. */
function pageRoom(thread: string, image: ImageSource): number {
  const overhead = messageBytes({
    type: "image_page",
    content: {
      thread,
      image,
      offset: MAX_WIRE_BYTES,
      total: MAX_WIRE_BYTES,
      data: "",
      attempt: MAX_WIRE_BYTES,
    },
  });
  return Math.floor((MAX_PLAINTEXT_BYTES - overhead) / 4) * 3;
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
  const room = pageRoom(thread, image);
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
