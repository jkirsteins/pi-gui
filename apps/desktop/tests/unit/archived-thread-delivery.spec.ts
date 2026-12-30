import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";

const sessionRef: SessionRef = { workspaceId: "ws", sessionId: "sess" };
const ARCHIVED = "The target thread is archived.";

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

for (const status of ["idle", "running"] as const) {
  test(`agent and background messages never unarchive a thread (${status})`, async () => {
    const { host, calls } = deliveryHost({ archived: true, status });
    const owner = createConversationOwner(host as never);
    await expect(owner.submitComposerToSession(sessionRef, "from an agent", [])).rejects.toThrow(
      ARCHIVED,
    );
    await expect(owner.deliverBackgroundInstruction(sessionRef, "from a schedule")).rejects.toThrow(
      ARCHIVED,
    );
    expect(calls).toEqual([]);
  });

  test(`only the user's own composer submit is marked as the user's (${status})`, async () => {
    const { host, calls } = deliveryHost({ archived: false, status });
    const owner = createConversationOwner(host as never);
    host.conversationState.composerAttachmentsBySession.clear();
    await owner.submitComposerToSession(sessionRef, "from an agent", []);
    await owner.deliverBackgroundInstruction(sessionRef, "from a schedule");
    expect(calls).toHaveLength(2);
    expect(calls.every((call) => call.restoresArchived !== true)).toBe(true);

    calls.length = 0;
    await owner.submitComposer(sessionRef, "from the user");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.restoresArchived).toBe(true);
  });
}

test("the user's own composer submit brings an archived thread back", async () => {
  const { host, calls } = deliveryHost({ archived: true, status: "idle" });
  const owner = createConversationOwner(host as never);
  await owner.submitComposer(sessionRef, "from the user");
  expect(calls).toEqual([{ kind: "unarchive" }, { kind: "send", restoresArchived: true }]);
});

test("a background message that is no longer wanted once the thread is ready is not sent", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  let ready = false;
  host.ensureSessionReady = async () => {
    await Promise.resolve();
    ready = true;
  };
  const owner = createConversationOwner(host as never);
  expect(
    await owner.deliverBackgroundInstruction(sessionRef, "notice", {
      alwaysQueue: true,
      stillWanted: () => !ready,
    }),
  ).toBeUndefined();
  expect(calls).toEqual([]);
  await owner.deliverBackgroundInstruction(sessionRef, "notice", {
    alwaysQueue: true,
    stillWanted: () => true,
  });
  expect(calls).toEqual([{ kind: "queue", restoresArchived: undefined }]);
});
