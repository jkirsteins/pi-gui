import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { appendAssistantDelta } from "../../electron/conversation/app-store-timeline";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";

const sessionRef: SessionRef = { workspaceId: "ws", sessionId: "sess" };

interface DriverCall {
  readonly kind: "send" | "queue" | "unarchive" | "respond";
  readonly restoresArchived?: boolean;
  readonly input?: { text?: string; literal?: boolean };
  readonly messages?: readonly { text: string; mode: string; literal?: boolean }[];
  readonly response?: unknown;
}

function deliveryHost(options: { archived: boolean; status: "idle" | "running" }) {
  const calls: DriverCall[] = [];
  const sessionErrors: string[] = [];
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
      sendUserMessage: async (
        _ref: SessionRef,
        input: { restoresArchived?: boolean; text?: string; literal?: boolean },
      ) => {
        calls.push({ kind: "send", restoresArchived: input.restoresArchived, input });
      },
      replaceQueuedMessages: async (
        _ref: SessionRef,
        messages: readonly { text: string; mode: string; literal?: boolean }[],
        driverOptions?: { restoresArchived?: boolean },
      ) => {
        calls.push({ kind: "queue", restoresArchived: driverOptions?.restoresArchived, messages });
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
    pendingDialog: (_ref: SessionRef, requestId: string) =>
      requestId === "r"
        ? { kind: "select" as const, requestId: "r", title: "Pick", options: ["A", "B"] }
        : undefined,
    respondToHostUiRequest: async (_ref: SessionRef, response: unknown) => {
      calls.push({ kind: "respond", response });
      return {} as never;
    },
    getQueuedComposerMessages: (): readonly unknown[] => [],
    passTurnGate: () => Promise.resolve(),
    waitForStartingPrompt: () => Promise.resolve(),
    isThreadPaused: () => false,
    releaseTurn: () => undefined,
    consumeInterruptedRun: () => false,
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
    withSessionError: async (_ref: SessionRef, error: unknown) => {
      sessionErrors.push(error instanceof Error ? error.message : String(error));
      return {} as never;
    },
    withError: async () => ({}) as never,
    emit: () => ({}) as never,
  };
  return { host, calls, sessionErrors };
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

test("idle card text is sent to the driver as literal", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "idle" });
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", text: "!ls" });
  expect(calls.find((call) => call.kind === "respond")?.response).toEqual({
    requestId: "r",
    cancelled: true,
  });
  const sends = calls.filter((call) => call.kind === "send");
  expect(sends).toHaveLength(1);
  expect(sends[0]?.input).toMatchObject({ text: "!ls", literal: true });
});

test("card text the driver refuses leaves the card unanswered", async () => {
  const { host, calls, sessionErrors } = deliveryHost({ archived: false, status: "running" });
  host.driver.replaceQueuedMessages = async () => {
    throw new Error("the driver refused it");
  };
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", option: "A", text: "keep it" });
  expect(calls.filter((call) => call.kind === "respond")).toEqual([]);
  expect(sessionErrors).toEqual(["the driver refused it"]);
});

test("card text is queued literal and ahead of a queued shell command", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "running" });
  const stamp = "2026-09-21T00:00:00.000Z";
  host.getQueuedComposerMessages = () => [
    {
      id: "shell",
      mode: "followUp",
      text: "!ls",
      attachments: [],
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", option: "A", text: "!keep it" });
  const order = calls.map((call) => call.kind);
  expect(order.indexOf("queue")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("respond")).toBeGreaterThan(order.indexOf("queue"));
  const queued = calls.find((call) => call.kind === "queue")?.messages ?? [];
  expect(queued.map((message) => [message.text, message.mode, message.literal])).toEqual([
    ["!keep it", "steer", true],
    ["!ls", "followUp", undefined],
  ]);
});

test("card text goes ahead of an earlier queued steer", async () => {
  const { host, calls } = deliveryHost({ archived: false, status: "running" });
  const stamp = "2026-09-21T00:00:00.000Z";
  host.getQueuedComposerMessages = () => [
    {
      id: "prior",
      mode: "steer",
      text: "prior steer",
      attachments: [],
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  const owner = createConversationOwner(host as never);
  await owner.answerQuestionCard(sessionRef, { requestId: "r", option: "A", text: "card note" });
  const queued = calls.find((call) => call.kind === "queue")?.messages ?? [];
  expect(queued.map((message) => [message.text, message.literal])).toEqual([
    ["card note", true],
    ["prior steer", undefined],
  ]);
});
