import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread, TranscriptMessage } from "../../contracts/desktop-state";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";
import {
  createOrchestrationRuntimeExtension,
  type ArchiveChildResult,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

const timestamp = "2026-12-17T00:00:00.000Z";

function child(id: string, parentSessionId: string): OrchestrationChildThread {
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId,
    childWorkspaceId: "ws",
    childSessionId: id,
    title: id,
    goal: id,
    status: "complete",
    latestTranscript: "",
    transcript: [],
    evidence: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

const reply: readonly TranscriptMessage[] = [
  { kind: "message", id: "reply", role: "assistant", createdAt: timestamp, text: "Done." },
];

function threadContext(sessionId: string): ExtensionContext {
  return { sessionManager: { getSessionId: () => sessionId } } as unknown as ExtensionContext;
}

test("an archive-child request archives only a direct child of the thread that sent it", async () => {
  let children: readonly OrchestrationChildThread[] = [child("A1", "A"), child("B1", "B")];
  const archived = new Set<string>();
  const host = {
    initialize: async () => undefined,
    orchestrationChildren: () => children,
    orchestrationState: () => ({ workspaces: [], orchestrationChildren: children }),
    replaceOrchestrationChildren: (next: readonly OrchestrationChildThread[]) => {
      children = next;
    },
    sessionFromState: (ref: SessionRef) => ({
      title: ref.sessionId,
      status: "idle",
      updatedAt: timestamp,
      ...(archived.has(ref.sessionId) ? { archivedAt: timestamp } : {}),
    }),
    ensureSessionReady: async () => undefined,
    lastRunOutcome: () => "completed" as const,
    archiveIdleSession: async (ref: SessionRef) => {
      archived.add(ref.sessionId);
    },
    archiveDescendants: async () => undefined,
    turnStartPending: () => false,
    withdrawTurnStart: () => false,
    getQueuedComposerMessages: () => [],
    transcriptFor: () => reply,
    schedulePersistUiState: () => undefined,
    persistUiState: async () => undefined,
    emit: () => undefined,
  };
  const owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );
  const bridge = {
    archiveChild: (
      ctx: ExtensionContext,
      input: Parameters<typeof owner.archiveChildOnRequest>[1],
    ) =>
      owner.archiveChildOnRequest(
        { workspaceId: "ws", sessionId: ctx.sessionManager.getSessionId() },
        input,
      ),
  } as unknown as OrchestrationRuntimeBridge;

  const handlers = new Map<string, ((data: unknown) => void)[]>();
  let sessionStart: ((event: unknown, ctx: ExtensionContext) => void) | undefined;
  const pi = {
    registerTool: () => undefined,
    on: (name: string, handler: typeof sessionStart) => {
      if (name === "session_start") sessionStart = handler;
    },
    events: {
      on: (channel: string, handler: (data: unknown) => void) => {
        handlers.set(channel, [...(handlers.get(channel) ?? []), handler]);
      },
      emit: (channel: string, data: unknown) => {
        for (const handler of handlers.get(channel) ?? []) handler(data);
      },
    },
  } as unknown as ExtensionAPI;
  await createOrchestrationRuntimeExtension(bridge)(pi);
  sessionStart?.({ type: "session_start" }, threadContext("A"));

  const replies: { name: string; result: ArchiveChildResult }[] = [];
  const request = (name: string, sessionId: string, childThreadId: string) =>
    pi.events.emit("pi-gui:archive-child", {
      sessionId,
      childThreadId,
      when: "now",
      reply: (result: ArchiveChildResult) => replies.push({ name, result }),
    });

  request("foreign sender", "B", "B1");
  request("A asks for B1", "A", "B1");
  request("A asks for A1", "A", "A1");

  await expect.poll(() => replies.length).toBe(2);
  const byName = (name: string) => replies.find((entry) => entry.name === name)?.result;
  expect(byName("foreign sender")).toBeUndefined();
  expect(byName("A asks for B1")?.archived).toBe(false);
  expect(byName("A asks for B1")?.reason).toContain("direct child");
  expect(byName("A asks for A1")).toEqual({ archived: true });
  expect([...archived]).toEqual(["A1"]);
});
