import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  SUPPORTED_COMPOSER_IMAGE_TYPES,
  acceptComposerAttachments,
  composerImageAggregateLimitError,
  composerImageBytesLimitError,
  composerImagePixelsLimitError,
  totalComposerImageBytes,
} from "../../contracts/composer-attachments";
import type {
  ComposerAttachment,
  ComposerFileAttachment,
  ComposerImageAttachment,
  DesktopAppState,
} from "../../contracts/desktop-state";
import { sniffImageType } from "../conversation/local-images";
import { ERROR_MAX_CHARS } from "./phone-commands";
import { findSessionByKey } from "./phone-projection";
import { cutChars } from "./phone-questions";

export const PHONE_FILE_MAX_BYTES = 26_214_400;
export const UPLOAD_ACK_EVERY = 8;
export const UPLOAD_INTERRUPTED = "The upload was interrupted. Send again.";
export const ATTACHMENT_MISSING = "An attachment is missing. Send again.";
export const UNSUPPORTED_IMAGE = "Image type is not supported. Use PNG, JPEG, GIF or WebP.";
export const FILE_TOO_LARGE = "File is larger than 25 MB.";
const NOT_SAVED = "An attachment could not be saved.";

const UPLOAD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MAX_NAME_CODE_POINTS = 100;
const MAX_EXTENSION_CODE_POINTS = 16;
const MAX_NAME_TRIES = 1000;

export type ImageSize = { readonly width: number; readonly height: number };

export interface PhoneUploadsOptions {
  readonly root: string;
  readonly snapshot: () => DesktopAppState;
  readonly measure: (bytes: Buffer) => ImageSize | undefined;
  readonly send: (message: Message) => void;
  readonly writeFile?: (file: string, bytes: Buffer) => Promise<void>;
}

export type TakeResult =
  { readonly attachments: readonly ComposerAttachment[] } | { readonly error: string };

interface Receiving {
  readonly upload: string;
  readonly command: string;
  readonly thread: string | undefined;
  readonly kind: "image" | "file";
  readonly name: string;
  readonly size: number;
  readonly chunks: Buffer[];
  received: number;
  chunkCount: number;
  completing: boolean;
}

interface Held {
  readonly upload: string;
  readonly command: string;
  readonly thread: string | undefined;
  readonly name: string;
  readonly size: number;
  readonly image?: ComposerImageAttachment;
  readonly waiting?: string;
}

export function safeUploadName(name: string): string {
  let result = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
  result = Array.from(result)
    .filter((char) => char.charCodeAt(0) >= 0x20 && char.charCodeAt(0) !== 0x7f)
    .join("")
    .replace(/:/g, "_")
    .trim();
  result = result.replace(/^[.\s]+/, "").trim();
  const points = Array.from(result);
  if (points.length > MAX_NAME_CODE_POINTS) {
    const extension = path.extname(result);
    const extensionPoints = Array.from(extension);
    const keep = extensionPoints.length <= MAX_EXTENSION_CODE_POINTS ? extensionPoints.length : 0;
    const stem = points.slice(0, points.length - keep).slice(0, MAX_NAME_CODE_POINTS - keep);
    result = stem.join("").trimEnd() + (keep > 0 ? extension : "");
  }
  return result === "" ? "attachment" : result;
}

export function threadFolderName(thread: string): string {
  return thread.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, (dots) => "_".repeat(dots.length));
}

const writeNew = (file: string, bytes: Buffer): Promise<void> =>
  fs.writeFile(file, bytes, { flag: "wx" });

const ignore = (): void => undefined;

async function removeQuietly(file: string): Promise<void> {
  await fs.unlink(file).catch(() => undefined);
}

export class PhoneUploads {
  private receiving: Receiving | undefined;
  private held: Held[] = [];
  private readonly completions = new Set<Promise<void>>();
  private disposed = false;

  constructor(private readonly options: PhoneUploadsOptions) {}

  start(raw: unknown): void {
    if (this.disposed) return;
    const record = (raw ?? {}) as Record<string, unknown>;
    const upload = record.upload;
    if (typeof upload !== "string" || !UPLOAD_ID.test(upload)) return;
    const name = typeof record.name === "string" ? safeUploadName(record.name) : "attachment";
    const command = record.command;
    const thread = record.thread === null ? undefined : record.thread;
    const kind = record.kind;
    const size = record.size;
    if (
      typeof command !== "string" ||
      command === "" ||
      Array.from(command).length > 128 ||
      (thread !== undefined && (typeof thread !== "string" || thread === "")) ||
      (kind !== "image" && kind !== "file") ||
      typeof record.name !== "string" ||
      typeof size !== "number" ||
      !Number.isInteger(size) ||
      size < 0
    ) {
      this.receiving = undefined;
      this.fail(upload, name, "Invalid upload");
      return;
    }
    if (this.held.length > 0 && this.held[0]!.command !== command) this.drop();
    this.receiving = undefined;
    if (thread !== undefined) {
      const found = findSessionByKey(this.options.snapshot(), thread as string);
      if (!found) return this.fail(upload, name, "Unknown thread");
      if (found.session.archivedAt) return this.fail(upload, name, "The thread is archived");
    }
    if (kind === "image") {
      const heldBytes = totalComposerImageBytes(this.heldImages());
      const limit =
        composerImageBytesLimitError(size) ?? composerImageAggregateLimitError(heldBytes + size);
      if (limit) return this.fail(upload, name, limit.message);
    } else if (size > PHONE_FILE_MAX_BYTES) {
      return this.fail(upload, name, FILE_TOO_LARGE);
    }
    const receiving: Receiving = {
      upload,
      command,
      thread: thread as string | undefined,
      kind,
      name,
      size,
      chunks: [],
      received: 0,
      chunkCount: 0,
      completing: false,
    };
    this.receiving = receiving;
    if (size === 0) this.track(receiving);
  }

  chunk(raw: unknown): void {
    const receiving = this.receiving;
    if (this.disposed || !receiving || receiving.completing) return;
    const record = (raw ?? {}) as Record<string, unknown>;
    if (record.upload !== receiving.upload) return;
    const { data, offset } = record;
    if (
      offset !== receiving.received ||
      typeof data !== "string" ||
      data.length % 4 !== 0 ||
      !BASE64.test(data)
    ) {
      return this.interrupt(receiving);
    }
    const bytes = Buffer.from(data, "base64");
    if (bytes.length === 0 || receiving.received + bytes.length > receiving.size) {
      return this.interrupt(receiving);
    }
    receiving.chunks.push(bytes);
    receiving.received += bytes.length;
    receiving.chunkCount += 1;
    if (receiving.received === receiving.size) {
      this.track(receiving);
    } else if (receiving.chunkCount % UPLOAD_ACK_EVERY === 0) {
      this.options.send({
        type: "upload_ack",
        content: { upload: receiving.upload, received: receiving.received },
      });
    }
  }

  take(command: string, thread: string, ids: readonly string[]): Promise<TakeResult> {
    return this.takeInto(
      command,
      thread,
      ids,
      path.join(this.options.root, threadFolderName(thread)),
    );
  }

  /** Takes the uploads of a `start_thread`, which name no thread. */
  takeForStart(command: string, project: string, ids: readonly string[]): Promise<TakeResult> {
    return this.takeInto(
      command,
      undefined,
      ids,
      path.join(this.options.root, "new-thread", threadFolderName(project)),
    );
  }

  private async takeInto(
    command: string,
    thread: string | undefined,
    ids: readonly string[],
    folder: string,
  ): Promise<TakeResult> {
    const entries: Held[] = [];
    for (const id of ids) {
      const entry = this.held.find((held) => held.upload === id);
      if (!entry || entry.command !== command || entry.thread !== thread) {
        this.drop(command);
        return { error: ATTACHMENT_MISSING };
      }
      entries.push(entry);
    }
    const mine = this.held.filter((held) => held.command === command);
    this.held = this.held.filter((held) => held.command !== command);
    const linked: string[] = [];
    try {
      if (entries.some((entry) => entry.waiting)) await fs.mkdir(folder, { recursive: true });
      const attachments: ComposerAttachment[] = [];
      for (const entry of entries) {
        if (entry.image) {
          attachments.push(entry.image);
          continue;
        }
        const target = await this.claimName(folder, entry, linked);
        attachments.push(target);
      }
      await Promise.all(
        mine.filter((entry) => !entries.includes(entry)).map((entry) => this.discard(entry)),
      );
      return { attachments };
    } catch {
      await Promise.all(linked.map(removeQuietly));
      await Promise.all(mine.map((entry) => this.discard(entry)));
      return { error: NOT_SAVED };
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.receiving = undefined;
    await Promise.all([...this.completions]);
    const held = this.held;
    this.held = [];
    await Promise.all(held.map((entry) => this.discard(entry)));
  }

  private track(receiving: Receiving): void {
    const done: Promise<void> = this.complete(receiving)
      .catch(ignore)
      .finally(() => {
        this.completions.delete(done);
      });
    this.completions.add(done);
  }

  private async claimName(
    folder: string,
    entry: Held,
    linked: string[],
  ): Promise<ComposerFileAttachment> {
    const extension = path.extname(entry.name);
    const stem = entry.name.slice(0, entry.name.length - extension.length);
    for (let n = 1; n <= MAX_NAME_TRIES; n += 1) {
      const named = n === 1 ? entry.name : `${stem} (${n})${extension}`;
      const target = path.join(folder, named);
      try {
        await fs.link(entry.waiting!, target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw error;
      }
      linked.push(target);
      await fs.unlink(entry.waiting!);
      return {
        id: randomUUID(),
        kind: "file",
        name: named,
        mimeType: "application/octet-stream",
        fsPath: target,
        sizeBytes: entry.size,
      };
    }
    throw new Error("no free name");
  }

  private heldImages(): ComposerImageAttachment[] {
    return this.held.flatMap((entry) => (entry.image ? [entry.image] : []));
  }

  drop(command?: string): void {
    const dropped = this.held.filter((entry) => command === undefined || entry.command === command);
    this.held = this.held.filter((entry) => !dropped.includes(entry));
    if (command !== undefined && this.receiving?.command === command) {
      this.interrupt(this.receiving);
    }
    Promise.all(dropped.map((entry) => this.discard(entry))).catch(ignore);
  }

  private async discard(entry: Held): Promise<void> {
    if (entry.waiting) await removeQuietly(entry.waiting);
  }

  private interrupt(receiving: Receiving): void {
    this.fail(receiving.upload, receiving.name, UPLOAD_INTERRUPTED);
    this.receiving = undefined;
  }

  private fail(upload: string, name: string, reason: string): void {
    this.options.send({
      type: "upload_result",
      content: { upload, ok: false, error: cutChars(`${name}: ${reason}`, ERROR_MAX_CHARS) },
    });
  }

  private succeed(upload: string): void {
    this.options.send({ type: "upload_result", content: { upload, ok: true } });
  }

  private async complete(receiving: Receiving): Promise<void> {
    receiving.completing = true;
    const bytes = Buffer.concat(receiving.chunks);
    const base = {
      upload: receiving.upload,
      command: receiving.command,
      thread: receiving.thread,
      name: receiving.name,
      size: receiving.size,
    };
    if (receiving.kind === "image") {
      const refusal = this.checkImage(receiving, bytes);
      if (typeof refusal === "string") {
        this.receiving = undefined;
        return this.fail(receiving.upload, receiving.name, refusal);
      }
      this.held.push({ ...base, image: refusal });
      this.receiving = undefined;
      return this.succeed(receiving.upload);
    }
    const waiting = path.join(this.options.root, ".incoming", randomUUID());
    try {
      await fs.mkdir(path.dirname(waiting), { recursive: true });
      await (this.options.writeFile ?? writeNew)(waiting, bytes);
    } catch {
      await removeQuietly(waiting);
      if (this.receiving === receiving && !this.disposed) {
        this.receiving = undefined;
        this.fail(receiving.upload, receiving.name, NOT_SAVED);
      }
      return;
    }
    if (this.disposed || this.receiving !== receiving) {
      await removeQuietly(waiting);
      return;
    }
    this.receiving = undefined;
    this.held.push({ ...base, waiting });
    this.succeed(receiving.upload);
  }

  private checkImage(receiving: Receiving, bytes: Buffer): ComposerImageAttachment | string {
    const mimeType = sniffImageType(bytes.subarray(0, 12));
    if (!mimeType || !SUPPORTED_COMPOSER_IMAGE_TYPES.some((type) => type.mimeType === mimeType)) {
      return UNSUPPORTED_IMAGE;
    }
    const size = this.options.measure(bytes);
    if (size) {
      const pixels = composerImagePixelsLimitError(size.width, size.height);
      if (pixels) return pixels.message;
    }
    const attachment: ComposerImageAttachment = {
      id: randomUUID(),
      kind: "image",
      name: receiving.name,
      mimeType,
      data: bytes.toString("base64"),
    };
    const accepted = acceptComposerAttachments(this.heldImages(), [attachment]);
    return accepted.ok ? attachment : accepted.error.message;
  }
}
