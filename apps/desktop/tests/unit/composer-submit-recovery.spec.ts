import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { appendAssistantDelta } from "../../electron/conversation/app-store-timeline";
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
    mcpSendBlock: () => undefined,
    hasPendingQuestion: () => false,
    getQueuedComposerMessages: () => [],
    passTurnGate: () => Promise.resolve(),
    waitForStartingPrompt: () => Promise.resolve(),
    releaseTurn: () => undefined,
    noteQueuedTurn: () => undefined,
    getQueuedComposerEditState: () => undefined,
    setQueuedComposerEditState: () => undefined,
    persistComposerAttachments: async () => undefined,
    closePendingQuestions: async () => undefined,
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

test("a failed queue write on a running thread hands the reply back and removes its row", async () => {
  const { host } = deliveryHost({ archived: false, status: "running" });
  const key = "ws:sess";
  host.conversationState.composerDraftsBySession.set(key, "my reply");
  host.hasPendingQuestion = () => true;
  host.driver.replaceQueuedMessages = async () => {
    throw new Error("runtime went away");
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "my reply");
  expect(host.conversationState.composerDraftsBySession.get(key)).toBe("my reply");
  expect(host.conversationState.transcriptCache.get(key)).toEqual([]);
});

test("a follow-up queued after a busy refusal keeps the streaming reply in one row", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  const { transcriptCache, activeAssistantMessageBySession } = host.conversationState;
  appendAssistantDelta(
    transcriptCache as never,
    activeAssistantMessageBySession,
    sessionRef,
    "One assistant ",
  );
  host.driver.sendUserMessage = async () => {
    throw Object.assign(new Error("Session is already streaming"), { code: "SESSION_BUSY" });
  };
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "follow up after this turn");
  expect(calls.map((entry) => entry.kind)).toEqual(["queue"]);
  appendAssistantDelta(
    transcriptCache as never,
    activeAssistantMessageBySession,
    sessionRef,
    "reply",
  );
  expect(transcriptCache.get("ws:sess")).toMatchObject([
    { role: "assistant", text: "One assistant reply" },
  ]);
});
