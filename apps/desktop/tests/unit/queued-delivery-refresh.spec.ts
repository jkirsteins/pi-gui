import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";

const sessionRef: SessionRef = { workspaceId: "ws", sessionId: "sess" };
interface DriverCall {
  readonly kind: "send" | "queue" | "unarchive";
  readonly restoresArchived?: boolean;
}

function deliveryHost(options: { archived: boolean; status: "idle" | "running" }) {
  const calls: DriverCall[] = [];
  const host = {
    initialize: async () => undefined,
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      activeAssistantMessageBySession: new Map<string, string>(),
      sessionErrorsBySession: new Map<string, string>(),
      composerDraftsBySession: new Map<string, string>(),
      composerAttachmentsBySession: new Map<string, readonly unknown[]>(),
      loadedTranscriptKeys: new Set<string>(["ws:sess"]),
      sessionCommandsBySession: new Map<string, readonly unknown[]>(),
    },
    driver: {
      sendUserMessage: async (_ref: SessionRef, input: { restoresArchived?: boolean }) => {
        calls.push({ kind: "send", restoresArchived: input.restoresArchived });
      },
      replaceQueuedMessages: async (
        _ref: SessionRef,
        _messages: readonly unknown[],
        driverOptions?: { restoresArchived?: boolean },
      ) => {
        calls.push({ kind: "queue", restoresArchived: driverOptions?.restoresArchived });
      },
      unarchiveSession: async () => {
        calls.push({ kind: "unarchive" });
      },
    },
    ensureSessionReady: async () => undefined,
    runtimeForWorkspace: () => undefined,
    sessionFromState: () => ({
      updatedAt: "2026-09-21T00:00:00.000Z",
      title: "Target",
      status: options.status,
      ...(options.archived ? { archivedAt: "2026-09-21T00:00:00.000Z" } : {}),
    }),
    hasPendingQuestion: () => false,
    getQueuedComposerMessages: () => [],
    passTurnGate: () => Promise.resolve(),
    waitForStartingPrompt: () => Promise.resolve(),
    isThreadPaused: () => false,
    isStoppedForBilling: () => false,
    hasRestoredCard: () => false,
    diskLevel: () => "normal" as const,
    releaseTurn: () => undefined,
    consumeInterruptedRun: () => false,
    noteQueuedTurn: () => undefined,
    getQueuedComposerEditState: () => undefined,
    setQueuedComposerEditState: () => undefined,
    persistComposerAttachments: async () => undefined,
    closePendingQuestions: async () => undefined,
    closeQuestionsForStop: async () => undefined,
    recordUserMessageRecency: () => true,
    publishSelectedTranscriptFor: () => undefined,
    publishComposerAttachments: () => undefined,
    setComposerDraftForSession: () => undefined,
    refreshState: async () => ({}) as never,
    withSessionError: async () => ({}) as never,
    withError: async () => ({}) as never,
    emit: () => ({}) as never,
  };
  return { host, calls };
}

test("a message that was queued counts as delivered when the refresh after it fails", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  host.refreshState = async () => {
    throw new Error("listSessions failed");
  };
  const owner = createConversationOwner(host as never);
  await owner.deliverBackgroundInstruction(sessionRef, "eject", { alwaysQueue: true });
  expect(calls).toEqual([{ kind: "queue", restoresArchived: undefined }]);
});
