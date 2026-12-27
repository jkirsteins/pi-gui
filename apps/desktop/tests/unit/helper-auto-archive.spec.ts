import { expect, test } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread, TranscriptMessage } from "../../contracts/desktop-state";
import { archiveOrderUnder } from "../../contracts/archive-family";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";
import {
  createOrchestrationRuntimeTools,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

const timestamp = "2026-10-26T00:00:00.000Z";
const helperGoal = "Look into the build.";
const designerGoal = "Role: designer | Effort: medium | Task: X\nDesign it.";

function child(
  id: string,
  parent: string,
  goal: string,
  extra: Partial<OrchestrationChildThread> = {},
): OrchestrationChildThread {
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId: parent,
    childWorkspaceId: "ws",
    childSessionId: id,
    title: id,
    goal,
    status: "complete",
    latestTranscript: "",
    transcript: [],
    evidence: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...extra,
  };
}

const reply: readonly TranscriptMessage[] = [
  { kind: "message", id: "reply", role: "assistant", createdAt: timestamp, text: "Done." },
];

const ref = (sessionId: string): SessionRef => ({ workspaceId: "ws", sessionId });
const parentRef = ref("P");

function setup() {
  const children = [
    child("H", "P", helperGoal),
    child("G", "H", helperGoal),
    child("H2", "P", helperGoal),
    child("H3", "P", helperGoal),
    child("D", "P", designerGoal),
    child("H4", "P", helperGoal, {
      noticeDue: { id: "n", requestedAt: timestamp, runSeen: true },
    }),
    child("H5", "P", helperGoal),
  ];
  const links = children.map((entry) => ({
    parentWorkspaceId: "ws",
    parentSessionId: entry.parentSessionId,
    childWorkspaceId: "ws",
    childSessionId: entry.childSessionId,
  }));
  const archivedAt = new Set<string>();
  const writes: string[] = [];
  const host = {
    initialize: async () => undefined,
    orchestrationChildren: () => children,
    orchestrationState: () => ({ workspaces: [], orchestrationChildren: children }),
    replaceOrchestrationChildren: () => undefined,
    archiveOrderUnder: (target: SessionRef) =>
      archiveOrderUnder({ workflows: [], childThreadLinks: links }, target),
    beginArchiving: () => undefined,
    endArchiving: () => undefined,
    sessionFromState: (target: SessionRef) => ({
      title: target.sessionId,
      status: target.sessionId === "H3" ? "running" : "idle",
      updatedAt: timestamp,
      ...(archivedAt.has(target.sessionId) ? { archivedAt: timestamp } : {}),
    }),
    ensureSessionReady: async () => undefined,
    lastRunOutcome: () => "completed" as const,
    archiveIdleSession: async (target: SessionRef) => {
      writes.push(target.sessionId);
      archivedAt.add(target.sessionId);
    },
    turnStartPending: () => false,
    turnStartGranted: () => false,
    withdrawTurnStart: () => false,
    getQueuedComposerMessages: () => [],
    transcriptFor: () => reply,
    stopThreadRunIfBusy: async () => false,
    appendThreadNote: async () => {
      writes.push("note");
    },
    schedulePersistUiState: () => undefined,
    persistUiState: async () => undefined,
    emit: () => undefined,
  };
  const owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );
  return { owner, writes };
}

const reportFrom = (sessionId: string, status: string): SessionDriverEvent =>
  ({
    type: "transcriptItemAppended",
    sessionRef: parentRef,
    timestamp,
    item: {
      kind: "custom",
      id: `entry-${sessionId}`,
      createdAt: timestamp,
      customType: "pi-gui.thread-message",
      text: "report",
      threadMessage: {
        id: `tm-${sessionId}`,
        kind: "run-ended",
        senderWorkspaceId: "ws",
        senderSessionId: sessionId,
        project: "project",
        status,
      },
    },
  }) as unknown as SessionDriverEvent;

test("a helper is archived once its report reaches its parent", async () => {
  const f = setup();
  expect(f.writes).toEqual([]);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  for (const [id, status] of [
    ["H", "completed"],
    ["H2", "failed"],
    ["H3", "completed"],
    ["D", "completed"],
    ["H4", "completed"],
  ] as const) {
    f.owner.handleChildSessionEvent(reportFrom(id, status));
    await settle();
  }
  expect(f.writes).toEqual(["G", "H", "H2"]);

  const stopped = await f.owner.stopChildThreadToolResult(parentRef, {
    threadId: "H5",
    reason: "enough",
  });
  expect(f.writes).toEqual(["G", "H", "H2", "note", "H5"]);
  expect((stopped.content[0] as { text: string }).text).toContain("It was archived.");

  const bridge = {} as unknown as OrchestrationRuntimeBridge;
  const create = createOrchestrationRuntimeTools(bridge).find(
    (tool) => tool.name === "create_child_thread",
  )!;
  expect(create.promptGuidelines).toContain(
    "A child whose prompt has no Role: header is archived once its report reaches you. For more work, start a new child thread.",
  );
});
