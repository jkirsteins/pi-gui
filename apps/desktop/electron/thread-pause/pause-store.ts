import { readdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { sessionKey, type AppSender, type ThreadMessageDetails } from "@pi-gui/session-driver";
import type { QueuedComposerMessage } from "../../contracts/desktop-state";
import { readJsonWithBackup, writeFileAtomicQueued } from "../persistence/atomic-file-write";
import { decodeAttachments } from "../persistence/attachment-store";
import type { ThreadRef } from "./pause-tree";

export const THREAD_PAUSES_FILE = "thread-pauses.json";
const QUEUES_DIR = "thread-pause-queues";

export interface SavedPauseThread extends ThreadRef {
  /** The thread's step was cut off, or its run is not yet reported as ended by the pause. */
  readonly cut: boolean;
}

export interface SavedPauseTree {
  readonly root: ThreadRef;
  readonly pausedAt: string;
  readonly threads: readonly SavedPauseThread[];
}

export interface LoadedPauses {
  readonly trees: readonly SavedPauseTree[];
  /** Saved queues by thread key, of every queue file. */
  readonly queues: ReadonlyMap<string, readonly QueuedComposerMessage[]>;
  /** A queue file that did not decode, by thread key: "<file> could not be read: <reason>". */
  readonly queueErrors: ReadonlyMap<string, string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function fail(message: string): never {
  throw new Error(message);
}

function exactKeys(record: Record<string, unknown>, keys: readonly string[], path: string): void {
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) fail(`${path}.${key} is not a known field`);
  }
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value === "") fail(`${path} must be a non-empty string`);
  return value;
}

function decodeRef(value: unknown, path: string, extra: readonly string[] = []): ThreadRef {
  if (!isRecord(value)) fail(`${path} must be an object`);
  exactKeys(value, ["workspaceId", "sessionId", ...extra], path);
  return {
    workspaceId: text(value.workspaceId, `${path}.workspaceId`),
    sessionId: text(value.sessionId, `${path}.sessionId`),
  };
}

export function decodePauseFile(value: unknown): SavedPauseTree[] {
  if (!isRecord(value)) fail("expected an object");
  exactKeys(value, ["version", "trees"], "file");
  if (value.version !== 1) fail(`version ${String(value.version)} is not supported`);
  if (!Array.isArray(value.trees)) fail("trees must be an array");
  return value.trees.map((entry: unknown, index) => {
    const path = `trees[${index}]`;
    if (!isRecord(entry)) fail(`${path} must be an object`);
    exactKeys(entry, ["root", "pausedAt", "threads"], path);
    if (!Array.isArray(entry.threads)) fail(`${path}.threads must be an array`);
    return {
      root: decodeRef(entry.root, `${path}.root`),
      pausedAt: text(entry.pausedAt, `${path}.pausedAt`),
      threads: entry.threads.map((thread: unknown, threadIndex) => {
        const threadPath = `${path}.threads[${threadIndex}]`;
        const ref = decodeRef(thread, threadPath, ["cut"]);
        if (typeof (thread as Record<string, unknown>).cut !== "boolean") {
          fail(`${threadPath}.cut must be a boolean`);
        }
        return { ...ref, cut: (thread as Record<string, unknown>).cut as boolean };
      }),
    };
  });
}

function optionalText(value: unknown, path: string): string | undefined {
  if (value === undefined) return undefined;
  return text(value, path);
}

function decodeAppSender(value: unknown, path: string): AppSender {
  if (!isRecord(value)) fail(`${path} must be an object`);
  if (value.kind === "pi-gui") {
    exactKeys(value, ["kind"], path);
    return { kind: "pi-gui" };
  }
  if (value.kind !== "workflow") fail(`${path}.kind is not valid`);
  exactKeys(value, ["kind", "parentTask", "subtask"], path);
  const subtask = optionalText(value.subtask, `${path}.subtask`);
  return {
    kind: "workflow",
    parentTask: text(value.parentTask, `${path}.parentTask`),
    ...(subtask === undefined ? {} : { subtask }),
  };
}

function decodeThreadMessage(value: unknown, path: string): ThreadMessageDetails {
  if (!isRecord(value)) fail(`${path} must be an object`);
  exactKeys(
    value,
    [
      "id",
      "kind",
      "senderWorkspaceId",
      "senderSessionId",
      "project",
      "title",
      "status",
      "appSender",
    ],
    path,
  );
  if (value.kind !== "message" && value.kind !== "run-ended") fail(`${path}.kind is not valid`);
  const senderWorkspaceId = optionalText(value.senderWorkspaceId, `${path}.senderWorkspaceId`);
  const senderSessionId = optionalText(value.senderSessionId, `${path}.senderSessionId`);
  const project = optionalText(value.project, `${path}.project`);
  const title = optionalText(value.title, `${path}.title`);
  const status = optionalText(value.status, `${path}.status`);
  return {
    id: text(value.id, `${path}.id`),
    kind: value.kind,
    ...(senderWorkspaceId === undefined ? {} : { senderWorkspaceId }),
    ...(senderSessionId === undefined ? {} : { senderSessionId }),
    ...(project === undefined ? {} : { project }),
    ...(title === undefined ? {} : { title }),
    ...(status === undefined ? {} : { status }),
    ...(value.appSender === undefined
      ? {}
      : { appSender: decodeAppSender(value.appSender, `${path}.appSender`) }),
  };
}

export function decodeQueueFile(value: unknown): QueuedComposerMessage[] {
  if (!isRecord(value)) fail("expected an object");
  exactKeys(value, ["version", "messages"], "file");
  if (value.version !== 1) fail(`version ${String(value.version)} is not supported`);
  if (!Array.isArray(value.messages)) fail("messages must be an array");
  return value.messages.map((entry: unknown, index) => {
    const path = `messages[${index}]`;
    if (!isRecord(entry)) fail(`${path} must be an object`);
    exactKeys(
      entry,
      ["id", "mode", "text", "attachments", "threadMessage", "literal", "createdAt", "updatedAt"],
      path,
    );
    if (entry.mode !== "steer" && entry.mode !== "followUp") fail(`${path}.mode is not valid`);
    if (typeof entry.text !== "string") fail(`${path}.text must be a string`);
    if (entry.literal !== undefined && typeof entry.literal !== "boolean") {
      fail(`${path}.literal must be a boolean`);
    }
    return {
      id: text(entry.id, `${path}.id`),
      mode: entry.mode,
      text: entry.text,
      attachments: decodeAttachments(entry.attachments),
      ...(entry.threadMessage !== undefined
        ? { threadMessage: decodeThreadMessage(entry.threadMessage, `${path}.threadMessage`) }
        : {}),
      ...(entry.literal === undefined ? {} : { literal: entry.literal }),
      createdAt: text(entry.createdAt, `${path}.createdAt`),
      updatedAt: text(entry.updatedAt, `${path}.updatedAt`),
    };
  });
}

function isMissing(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Owns `thread-pauses.json` (the paused trees) and one queue file per thread of a pausing or
 * paused tree under `thread-pause-queues/`. Both decode strictly; a file that does not decode
 * is never written or removed.
 */
export class ThreadPauseStore {
  private readonly pausesPath: string;
  private readonly queuesDir: string;
  private readError: Error | undefined;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(userDataDir: string) {
    this.pausesPath = join(userDataDir, THREAD_PAUSES_FILE);
    this.queuesDir = join(userDataDir, QUEUES_DIR);
  }

  /** Throws when the pause file could not be read at load: nothing may be saved over it. */
  assertWritable(): void {
    if (this.readError) throw this.readError;
  }

  async load(): Promise<LoadedPauses> {
    this.readError = undefined;
    let trees: SavedPauseTree[] = [];
    try {
      const read = await readJsonWithBackup(this.pausesPath);
      if (read.corrupted && !read.recovered) fail("the file is not valid JSON");
      if (read.value !== undefined) trees = decodePauseFile(read.value);
    } catch (error) {
      this.readError = new Error(`${THREAD_PAUSES_FILE} could not be read: ${reason(error)}`);
      throw this.readError;
    }
    const queues = new Map<string, readonly QueuedComposerMessage[]>();
    const queueErrors = new Map<string, string>();
    for (const name of await this.queueFileNames()) {
      let key: string;
      try {
        key = decodeURIComponent(name.slice(0, -".json".length));
      } catch {
        console.warn(`[thread-pause] skipping malformed queue file name ${name}`);
        continue;
      }
      try {
        const read = await readJsonWithBackup(join(this.queuesDir, name));
        // The backup is one save older and can miss the newest message.
        if (read.corrupted) fail("the file is not valid JSON");
        const messages = read.value === undefined ? [] : decodeQueueFile(read.value);
        if (messages.length > 0) queues.set(key, messages);
      } catch (error) {
        queueErrors.set(key, `${name} could not be read: ${reason(error)}`);
      }
    }
    return { trees, queues, queueErrors };
  }

  saveTrees(trees: readonly SavedPauseTree[]): Promise<void> {
    return this.enqueue(async () => {
      this.assertWritable();
      const contents = `${JSON.stringify({ version: 1, trees }, null, 2)}\n`;
      await writeFileAtomicQueued(this.pausesPath, contents, decodePauseFile);
    });
  }

  /** Saves a thread's queue; an empty queue removes its file, if that file decodes. */
  writeQueue(key: string, messages: readonly QueuedComposerMessage[]): Promise<void> {
    return this.enqueue(async () => {
      const path = this.queuePath(key);
      // Every write first reads the file: a corrupt one is never replaced or removed. All writes
      // go through this queue, so nothing changes the file between the read and the write.
      const read = await readJsonWithBackup(path);
      if (read.corrupted) {
        fail(`${path} could not be read: the file is not valid JSON; it was left unchanged`);
      }
      if (messages.length > 0) {
        const contents = `${JSON.stringify({ version: 1, messages }, null, 2)}\n`;
        await writeFileAtomicQueued(path, contents, decodeQueueFile);
        return;
      }
      if (read.value === undefined) return;
      decodeQueueFile(read.value);
      for (const file of [path, `${path}.bak`]) {
        try {
          await unlink(file);
        } catch (error) {
          if (!isMissing(error)) throw error;
        }
      }
    });
  }

  /** Resolves once no save is queued or running, also ones queued while it waits. */
  async flush(): Promise<void> {
    for (;;) {
      const pending = this.pending;
      await pending.catch(() => undefined);
      if (pending === this.pending) return;
    }
  }

  private enqueue(work: () => Promise<void>): Promise<void> {
    const run = this.pending.catch(() => undefined).then(work);
    this.pending = run;
    return run;
  }

  private async queueFileNames(): Promise<string[]> {
    try {
      return (await readdir(this.queuesDir)).filter((name) => name.endsWith(".json"));
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
  }

  private queuePath(key: string): string {
    return join(this.queuesDir, `${encodeURIComponent(key)}.json`);
  }
}
