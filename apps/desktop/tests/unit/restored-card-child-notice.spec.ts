import { expect, test } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread, TranscriptMessage } from "../../contracts/desktop-state";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";

const requestedAt = "2026-10-26T00:00:00.000Z";
const later = "2026-10-26T01:00:00.000Z";
const goal = "Role: designer | Effort: medium | Task: X\nDesign it.";

function child(id: string): OrchestrationChildThread {
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId: "P",
    childWorkspaceId: "ws",
    childSessionId: id,
    title: id,
    goal,
    status: "complete",
    latestTranscript: "",
    transcript: [],
    evidence: [],
    createdAt: requestedAt,
    updatedAt: requestedAt,
    // As after a restart: the notice is owed and no run of this launch was seen yet.
    noticeDue: { id: `due-${id}`, requestedAt, runSeen: false },
  };
}

const ref = (sessionId: string): SessionRef => ({ workspaceId: "ws", sessionId });

test("a child that shows a card again is reported when the answer's run ends", async () => {
  let children: OrchestrationChildThread[] = [child("C"), child("D")];
  const status: Record<string, string> = { C: "idle", D: "idle", P: "idle" };
  const transcripts: Record<string, TranscriptMessage[]> = { C: [], D: [] };
  const delivered: { to: string; text: string; status?: string; sender?: string }[] = [];
  const host = {
    initialize: async () => undefined,
    orchestrationChildren: () => children,
    orchestrationState: () => ({ workspaces: [], orchestrationChildren: children }),
    replaceOrchestrationChildren: (next: OrchestrationChildThread[]) => {
      children = next;
    },
    persistUiState: async () => undefined,
    schedulePersistUiState: () => undefined,
    emit: () => undefined,
    deliverBackgroundInstruction: async (
      target: SessionRef,
      text: string,
      delivery: { threadMessage?: { status?: string; senderSessionId?: string } },
    ) => {
      delivered.push({
        to: target.sessionId,
        text,
        ...(delivery.threadMessage?.status ? { status: delivery.threadMessage.status } : {}),
        ...(delivery.threadMessage?.senderSessionId
          ? { sender: delivery.threadMessage.senderSessionId }
          : {}),
      });
    },
    sessionFromState: (target: SessionRef) => ({
      title: target.sessionId,
      status: status[target.sessionId] ?? "idle",
      updatedAt: requestedAt,
    }),
    ensureSessionReady: async () => undefined,
    lastRunOutcome: () => "completed" as const,
    turnStartPending: () => false,
    turnStartGranted: () => false,
    isHeldByPause: () => false,
    getQueuedComposerMessages: () => [],
    transcriptFor: (target: SessionRef) => transcripts[target.sessionId] ?? [],
  };
  const owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );

  await owner.reportInterruptedChildRuns(new Set(["ws:D"]));
  await owner.childNoticesSettled();
  expect(delivered.map((entry) => [entry.to, entry.sender, entry.status])).toEqual([
    ["P", "C", "interrupted"],
  ]);

  const updated = (sessionId: string) =>
    ({
      type: "sessionUpdated",
      sessionRef: ref(sessionId),
      timestamp: later,
    }) as unknown as SessionDriverEvent;
  status.D = "running";
  owner.handleChildSessionEvent(updated("D"));
  await owner.childNoticesSettled();
  expect(delivered).toHaveLength(1);
  transcripts.D = [
    { kind: "message", id: "reply-d", role: "assistant", createdAt: later, text: "D done 4Q" },
  ];
  status.D = "idle";
  owner.handleChildSessionEvent(updated("D"));
  await owner.childNoticesSettled();

  const forD = delivered.filter((entry) => entry.sender === "D");
  expect(forD).toHaveLength(1);
  expect(forD[0]!.status).toBe("completed");
  expect(forD[0]!.text).toContain("Status: completed");
  expect(forD[0]!.text).toContain("D done 4Q");
  expect(delivered).toHaveLength(2);
});
