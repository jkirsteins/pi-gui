import { expect, test } from "@playwright/test";
import {
  SESSION_BUSY_ERROR_CODE,
  type SessionMessageInput,
  type SessionQueuedMessage,
  type SessionRef,
} from "@pi-gui/session-driver";
import type { ComposerAttachment, QueuedComposerMessage } from "../../contracts/desktop-state";
import { mergeQueuedComposerMessages } from "../../electron/application/app-store-utils";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";

const ref: SessionRef = { workspaceId: "ws", sessionId: "thread" };
const id = (letter: string) => `m-${letter.repeat(32)}`;

/** A send the fake driver holds until the test answers it. */
interface Held {
  readonly input: SessionMessageInput;
  resolve(): void;
  reject(error: Error): void;
}

function conversation(
  faults: { failClear?: boolean; failRefresh?: boolean; queueWriteMs?: number } = {},
) {
  let status: "idle" | "running" = "idle";
  let queue: QueuedComposerMessage[] = [];
  const sends: Held[] = [];
  const renames: string[] = [];
  const errors = new Map<string, { message: string }>();
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map(),
      sessionCommandsBySession: new Map(),
      sessionConfigBySession: new Map(),
      sessionErrorsBySession: errors,
      loadedTranscriptKeys: new Set(["ws:thread"]),
    },
    driver: {
      sendUserMessage: (_ref: SessionRef, input: SessionMessageInput) =>
        new Promise<void>((resolve, reject) => sends.push({ input, resolve, reject })),
      replaceQueuedMessages: async (_ref: SessionRef, messages: SessionQueuedMessage[]) => {
        if (faults.queueWriteMs) {
          await new Promise((resolve) => setTimeout(resolve, faults.queueWriteMs));
        }
        queue = mergeQueuedComposerMessages(queue, messages);
      },
      renameSession: async (_ref: SessionRef, title: string) => {
        renames.push(title);
      },
    },
    sessionFromState: () => ({ status }),
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    waitForStartingPrompt: async () => undefined,
    consumeInterruptedRun: () => false,
    isThreadPaused: () => false,
    diskLevel: () => "ok",
    hasPendingQuestion: () => false,
    getQueuedComposerMessages: () => queue,
    getQueuedComposerEditState: () => undefined,
    setQueuedComposerEditState: () => undefined,
    setComposerDraftForSession: () => undefined,
    persistComposerAttachments: async (_key: string, attachments: readonly unknown[]) => {
      if (faults.failClear && attachments.length === 0) throw new Error("attachment clear failed");
    },
    publishSelectedTranscriptFor: () => undefined,
    recordUserMessageRecency: () => undefined,
    noteQueuedTurn: () => undefined,
    clearPendingAutoTitle: () => undefined,
    applyLocalSessionUpdate: () => undefined,
    schedulePersistUiState: () => undefined,
    finishRuntimeCommandExecution: () => undefined,
    refreshState: async () => {
      if (faults.failRefresh) {
        faults.failRefresh = false;
        throw new Error("refresh failed");
      }
      return {} as never;
    },
    withSessionError: async (_ref: SessionRef, error: unknown) => {
      errors.set("ws:thread", { message: String(error) });
      return {} as never;
    },
    emit: () => ({}) as never,
  };
  const owner = createConversationOwner(host as never);
  return {
    submit: (text: string, messageId: string, attachments: readonly ComposerAttachment[] = []) =>
      owner.submitComposerToSession(ref, text, attachments, { userSubmit: true, messageId }),
    remove: (messageId: string) => owner.removeQueuedComposerMessage(ref, messageId),
    setStatus: (next: typeof status) => {
      status = next;
    },
    sends,
    renames,
    errors,
    queue: () => queue,
    queuedIds: () => queue.map((message) => message.id),
  };
}

const sent = async (calls: readonly Held[], count: number) => {
  await expect.poll(() => calls.length).toBe(count);
  return calls[count - 1]!;
};

test("a repeated id is sent once, and a failed send frees its id", async () => {
  const thread = conversation();
  const { sends } = thread;

  const first = thread.submit("hello", id("a"));
  const second = thread.submit("hello", id("a"));
  (await sent(sends, 1)).resolve();
  await Promise.all([first, second]);
  await thread.submit("hello", id("a"));
  expect(sends.map((call) => call.input.messageId)).toEqual([id("a")]);
  expect(thread.errors.size).toBe(0);

  thread.setStatus("running");
  await Promise.all([thread.submit("queued", id("b")), thread.submit("queued", id("b"))]);
  expect(thread.queuedIds()).toEqual([id("b")]);

  thread.setStatus("idle");
  const failing = thread.submit("broken", id("c"));
  (await sent(sends, 2)).reject(new Error("no model"));
  await failing;
  expect(thread.errors.get("ws:thread")?.message).toContain("no model");
  const retry = thread.submit("broken", id("c"));
  (await sent(sends, 3)).resolve();
  await retry;
  expect(sends.map((call) => call.input.messageId)).toEqual([id("a"), id("c"), id("c")]);
  expect(thread.errors.size).toBe(0);

  const busy = thread.submit("busy", id("d"));
  (await sent(sends, 4)).reject(
    Object.assign(new Error("Session is already streaming"), { code: SESSION_BUSY_ERROR_CODE }),
  );
  await busy;
  await thread.submit("busy", id("d"));
  expect(thread.queuedIds()).toEqual([id("b"), id("d")]);
  expect(sends).toHaveLength(4);

  await thread.submit("/name New title", id("e"));
  await thread.submit("/name New title", id("e"));
  expect(thread.renames).toEqual(["New title"]);

  const again = thread.submit("hello", id("f"));
  const call = await sent(sends, 5);
  expect([call.input.text, call.input.messageId]).toEqual(["hello", id("f")]);
  call.resolve();
  await again;
});

test("an id stays used when a step after the driver took the message fails", async () => {
  const running = conversation({ failClear: true });
  running.setStatus("running");
  const file: ComposerAttachment = {
    kind: "file",
    id: "note",
    name: "note.txt",
    mimeType: "text/plain",
    fsPath: "/tmp/note.txt",
  };
  await running.submit("queued", id("g"), [file]);
  expect(running.errors.get("ws:thread")?.message).toContain("attachment clear failed");
  await running.submit("queued", id("g"), [file]);
  expect(running.queuedIds()).toEqual([id("g")]);

  const idle = conversation({ failRefresh: true });
  const first = idle.submit("direct", id("h"));
  (await sent(idle.sends, 1)).resolve();
  await expect(first).rejects.toThrow("refresh failed");
  const repeat = idle.submit("direct", id("h"));
  await Promise.race([repeat, sent(idle.sends, 2).then((call) => call.resolve())]);
  expect(idle.sends.map(({ input }) => input.messageId)).toEqual([id("h")]);
});

test("removing one message while another is queued keeps the other", async () => {
  for (const order of ["remove first", "queue first"]) {
    const thread = conversation({ queueWriteMs: 5 });
    thread.setStatus("running");
    await thread.submit("first", id("a"));
    const steps = [() => thread.remove(id("a")), () => thread.submit("second", id("b"))];
    if (order === "queue first") steps.reverse();
    await Promise.all(steps.map((step) => step()));
    expect(thread.queuedIds(), order).toEqual([id("b")]);
  }
});
