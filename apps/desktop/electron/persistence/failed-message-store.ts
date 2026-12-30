import { readdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { ComposerAttachment, FailedComposerMessage } from "../../contracts/desktop-state";
import { decodeAttachments } from "./attachment-store";
import { readJsonWithBackup, writeFileAtomicQueued } from "./atomic-file-write";

/** The window's messages that were not sent, one file per thread, with no limit on their number. */
export class FailedMessageStore {
  private readonly rootDir: string;
  private readonly bySession = new Map<string, readonly FailedComposerMessage[]>();

  constructor(userDataDir: string) {
    this.rootDir = join(userDataDir, "failed-messages");
  }

  async load(): Promise<void> {
    let names: string[];
    try {
      names = await readdir(this.rootDir);
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    for (const name of names.filter((entry) => entry.endsWith(".json"))) {
      // One bad file keeps its data on disk and leaves the other threads' messages loading.
      try {
        const result = await readJsonWithBackup(join(this.rootDir, name));
        if (result.value === undefined) throw new Error("no readable copy");
        const messages = decodeFailedMessages(result.value);
        const key = decodeURIComponent(name.slice(0, -".json".length));
        if (messages.length > 0) this.bySession.set(key, messages);
      } catch (error) {
        console.error(`[failed-message-store] could not load "${name}"`, error);
      }
    }
  }

  list(key: string): readonly FailedComposerMessage[] {
    return this.bySession.get(key) ?? [];
  }

  find(key: string, messageId: string): FailedComposerMessage | undefined {
    return this.list(key).find((message) => message.id === messageId);
  }

  /** Keeps the message, in the place of an older one with its id. */
  async save(key: string, message: FailedComposerMessage): Promise<void> {
    const current = this.list(key);
    this.bySession.set(
      key,
      current.some((entry) => entry.id === message.id)
        ? current.map((entry) => (entry.id === message.id ? message : entry))
        : [...current, message],
    );
    await this.write(key);
  }

  async remove(key: string, messageId: string): Promise<void> {
    if (!this.find(key, messageId)) return;
    this.bySession.set(
      key,
      this.list(key).filter((message) => message.id !== messageId),
    );
    await this.write(key);
  }

  /** Forgets the threads that are gone. */
  async prune(activeKeys: ReadonlySet<string>): Promise<void> {
    for (const key of [...this.bySession.keys()]) {
      if (activeKeys.has(key)) continue;
      this.bySession.delete(key);
      for (const path of [this.filePath(key), `${this.filePath(key)}.bak`]) {
        await unlink(path).catch((error: unknown) => {
          if (!isMissing(error)) throw error;
        });
      }
    }
  }

  private async write(key: string): Promise<void> {
    await writeFileAtomicQueued(
      this.filePath(key),
      `${JSON.stringify(this.list(key))}\n`,
      decodeFailedMessages,
    );
  }

  private filePath(key: string): string {
    return join(this.rootDir, `${encodeURIComponent(key)}.json`);
  }
}

function decodeFailedMessages(value: unknown): FailedComposerMessage[] {
  if (!Array.isArray(value)) throw new Error("Invalid saved failed messages: expected an array.");
  return value.map((entry: unknown) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    if (
      typeof item.id !== "string" ||
      typeof item.text !== "string" ||
      typeof item.reason !== "string"
    )
      throw new Error("Invalid saved failed message.");
    return {
      id: item.id,
      text: item.text,
      reason: item.reason,
      attachments: decodeAttachments(item.attachments),
    };
  });
}

function isMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
