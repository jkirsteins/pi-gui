import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";

const sessionRef: SessionRef = { workspaceId: "ws", sessionId: "sess" };
const details = {
  id: "m1",
  kind: "message" as const,
  appSender: { kind: "workflow" as const, parentTask: "TASK-1" },
};

function idleHost(replace: (messages: readonly unknown[]) => Promise<void>) {
  const sends: unknown[] = [];
  const host = {
    conversationState: {
      transcriptCache: new Map<string, readonly unknown[]>(),
      sessionErrorsBySession: new Map<string, string>(),
    },
    driver: {
      sendUserMessage: (...args: unknown[]) => {
        sends.push(args);
        return new Promise<void>(() => undefined);
      },
      replaceQueuedMessages: async (_ref: SessionRef, messages: readonly unknown[]) =>
        replace(messages),
    },
    ensureSessionReady: async () => undefined,
    sessionFromState: () => ({ status: "idle", updatedAt: "t", title: "t" }),
    recordUserMessageRecency: () => true,
    publishSelectedTranscriptFor: () => undefined,
    getQueuedComposerMessages: () => [],
    passTurnGate: () => Promise.resolve(),
    releaseTurn: () => undefined,
    consumeInterruptedRun: () => false,
    noteQueuedTurn: () => undefined,
    refreshState: async () => ({}) as never,
  };
  return { host, sends };
}

test("a workflow message is queued, also on an idle thread", async () => {
  const lists: { text: string; mode: string }[][] = [];
  const queued = idleHost(async (messages) => {
    lists.push(messages as { text: string; mode: string }[]);
  });
  await expect(
    createConversationOwner(queued.host as never).deliverBackgroundInstruction(
      sessionRef,
      "Workflow notice",
      { alwaysQueue: true, threadMessage: details },
    ),
  ).resolves.toBeUndefined();
  const last = lists[lists.length - 1]!.at(-1)!;
  expect(last).toMatchObject({
    text: "Workflow notice",
    mode: "steer",
    threadMessage: details,
  });
  expect(queued.sends).toHaveLength(0);

  const failing = idleHost(() => Promise.reject(new Error("session closed")));
  await expect(
    createConversationOwner(failing.host as never).deliverBackgroundInstruction(
      sessionRef,
      "Workflow notice",
      { alwaysQueue: true, threadMessage: details },
    ),
  ).rejects.toThrow("session closed");
});
