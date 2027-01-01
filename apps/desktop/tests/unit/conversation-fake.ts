import { expect } from "@playwright/test";
import {
  sessionKey,
  type SessionMessageInput,
  type SessionQueuedMessage,
  type SessionRef,
} from "@pi-gui/session-driver";
import type { DesktopSubmitOptions } from "../../contracts/ipc";
import type { ComposerAttachment, QueuedComposerMessage } from "../../contracts/desktop-state";
import { withActionErrorScope } from "../../electron/application/action-error-scope";
import { mergeQueuedComposerMessages } from "../../electron/application/app-store-utils";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import type { QueuedComposerEditState } from "../../electron/conversation/session-state-map";
import type { UnsentMessages } from "../../electron/conversation/unsent-messages";
import type { PhoneCommandHost } from "../../electron/remote/phone-commands";
import { session, stateOf } from "./phone-fake-host";

export const ref: SessionRef = { workspaceId: "ws", sessionId: "thread" };

/** A send the fake driver holds until the test answers it. */
interface Held {
  readonly thread: string;
  readonly input: SessionMessageInput;
  accept(): void;
  resolve(): void;
  reject(error: Error): void;
}

/** A queue write the fake driver holds until the test answers it. */
interface HeldWrite {
  resolve(): void;
  reject(error: Error): void;
}

export function conversation(
  faults: {
    failClear?: boolean;
    failRefresh?: boolean;
    holdQueue?: boolean;
    queueWriteMs?: number;
    /** The extension command `/handoff` turns out to need a terminal. */
    blockedCommand?: boolean;
    /** The thread shows a card again after a launch. */
    restoredCard?: boolean;
    /** The thread has an open question (false only for a workflow lead, whose cards go elsewhere). */
    pendingQuestion?: boolean;
    /** The first send waits for `release` before it reaches the driver. */
    holdReady?: boolean;
  } = {},
) {
  let status: "idle" | "running" = "idle";
  let queue: QueuedComposerMessage[] = [];
  const sends: Held[] = [];
  const writes: HeldWrite[] = [];
  const renames: string[] = [];
  const queueWrites: SessionQueuedMessage[][] = [];
  const cardResponses: { requestId: string; cancelled: true }[] = [];
  const errors = new Map<string, { message: string }>();
  const drafts = new Map<string, string>();
  const attachments = new Map<string, readonly ComposerAttachment[]>();
  const unsent: UnsentMessages = new Map();
  let edit: QueuedComposerEditState | undefined;
  let release: (() => void) | undefined;
  let held = faults.holdReady === true;
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      composerDraftsBySession: drafts,
      composerAttachmentsBySession: attachments,
      unsentMessagesBySession: unsent,
      sessionCommandsBySession: new Map([
        ["ws:thread", [{ name: "handoff", source: "extension", sourceInfo: { path: "x.ts" } }]],
      ]),
      sessionConfigBySession: new Map(),
      sessionErrorsBySession: errors,
      loadedTranscriptKeys: new Set(["ws:thread"]),
    },
    driver: {
      sendUserMessage: (
        target: SessionRef,
        input: SessionMessageInput,
        options?: { readonly onAccepted?: () => void },
      ) =>
        new Promise<void>((resolve, reject) =>
          sends.push({
            thread: target.sessionId,
            input,
            accept: () => options?.onAccepted?.(),
            resolve,
            reject,
          }),
        ),
      replaceQueuedMessages: async (_ref: SessionRef, messages: SessionQueuedMessage[]) => {
        queueWrites.push(messages);
        if (faults.queueWriteMs) {
          await new Promise((resolve) => setTimeout(resolve, faults.queueWriteMs));
        }
        if (faults.holdQueue) {
          await new Promise<void>((resolve, reject) => writes.push({ resolve, reject }));
        }
        queue = mergeQueuedComposerMessages(queue, messages);
      },
      hasUserMessage: async () => false,
      renameSession: async (_ref: SessionRef, title: string) => {
        renames.push(title);
      },
    },
    sessionFromState: () => ({ status }),
    runtimeAcceptsCommands: () => true,
    ensureSessionReady: async () => {
      if (!held) return;
      held = false;
      await new Promise<void>((resolve) => (release = resolve));
    },
    publishComposerAttachments: () => undefined,
    runtimeForWorkspace: () => undefined,
    waitForStartingPrompt: async () => undefined,
    consumeInterruptedRun: () => false,
    isThreadPaused: () => false,
    isStoppedForBilling: () => false,
    hasRestoredCard: () => faults.restoredCard === true,
    diskLevel: () => "ok",
    hasPendingQuestion: () => faults.pendingQuestion === true,
    closePendingQuestions: async () => {
      cardResponses.push({ requestId: "restored-card", cancelled: true });
    },
    getQueuedComposerMessages: () => queue,
    getQueuedComposerEditState: () => edit,
    setQueuedComposerEditState: (_ref: SessionRef, next?: QueuedComposerEditState) => {
      edit = next;
    },
    setComposerDraftForSession: (target: SessionRef, draft: string) => {
      drafts.set(sessionKey(target), draft);
    },
    persistComposerAttachments: async (_key: string, attachments: readonly unknown[]) => {
      if (faults.failClear && attachments.length === 0) throw new Error("attachment clear failed");
    },
    persistUiState: async () => undefined,
    unsentMessageTaken: async () => undefined,
    saveUnsentBeforeSend: async () => undefined,
    publishSelectedTranscriptFor: () => undefined,
    recordUserMessageRecency: () => undefined,
    noteQueuedTurn: () => undefined,
    clearPendingAutoTitle: () => undefined,
    applyLocalSessionUpdate: () => undefined,
    schedulePersistUiState: () => undefined,
    getLearnedRuntimeCommandCompatibility: () => undefined,
    beginRuntimeCommandExecution: () => undefined,
    finishRuntimeCommandExecution: () =>
      faults.blockedCommand ? { blockedMessage: "needs a terminal" } : undefined,
    refreshSessionCommandsFor: async () => undefined,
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
  const phone = {
    snapshot: () => stateOf([session(ref.sessionId, "Thread", { status })]),
    hasMessage: (thread: SessionRef, messageId: string) => owner.hasMessage(thread, messageId),
    dropAttachments: () => undefined,
    queuedMessages: () => queue,
    submit: (
      thread: SessionRef,
      text: string,
      deliverAs: "steer" | "followUp" | undefined,
      attachments: readonly ComposerAttachment[],
      messageId?: string,
    ) => owner.submitPhoneMessage(thread, text, deliverAs, attachments, messageId),
  } as unknown as PhoneCommandHost;
  return {
    phone,
    writes,
    /** The window's own submit, answered as its request is. */
    windowSubmit: (
      text: string,
      messageId: string,
      options: DesktopSubmitOptions = {},
      target: SessionRef = ref,
    ) => withActionErrorScope(() => owner.submitComposer(target, text, { messageId, ...options })),
    drafts,
    attachments,
    unsent,
    openEdit: (next: QueuedComposerEditState) => {
      edit = next;
    },
    edit: () => edit,
    /** Lets the held first send reach the driver. */
    release: async () => {
      await expect.poll(() => release !== undefined).toBe(true);
      release?.();
    },
    submit: (text: string, messageId: string, attachments: readonly ComposerAttachment[] = []) =>
      owner.submitComposerToSession(ref, text, attachments, { userSubmit: true, messageId }),
    remove: (messageId: string) => owner.removeQueuedComposerMessage(ref, messageId),
    setStatus: (next: typeof status) => {
      status = next;
    },
    sends,
    queueWrites,
    cardResponses,
    renames,
    errors,
    queue: () => queue,
    queuedIds: () => queue.map((message) => message.id),
  };
}

export const sent = async <T>(calls: readonly T[], count: number) => {
  await expect.poll(() => calls.length).toBe(count);
  return calls[count - 1]!;
};
