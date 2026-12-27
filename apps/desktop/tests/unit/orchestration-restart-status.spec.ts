import { expect, test } from "@playwright/test";
import type {
  OrchestrationChildThread,
  OrchestrationEvidenceRecord,
  OrchestrationSupervisionLoop,
  SessionRecord,
  WorkspaceRecord,
} from "../../contracts/desktop-state";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createOrchestrationOwner,
  nextSupervisionRunAt,
} from "../../electron/orchestration/app-store-orchestration";

const past = "2026-12-01T00:00:00.000Z";
const parentRef = { workspaceId: "ws", sessionId: "parent" };

const workerReport = (childId: string): OrchestrationEvidenceRecord => ({
  id: `worker:${childId}-reply`,
  childThreadId: childId,
  kind: "worker_report",
  source: "worker-reported",
  status: "reported",
  title: "Worker reported output",
  detail: "Done.",
  createdAt: past,
});

const commandRecord = (childId: string): OrchestrationEvidenceRecord => ({
  id: `command:${childId}-call`,
  childThreadId: childId,
  kind: "command",
  source: "command",
  status: "passed",
  title: "Command or tool run",
  detail: "ls",
  command: "ls",
  toolName: "bash",
  createdAt: past,
});

const createdRecord = (childId: string): OrchestrationEvidenceRecord => ({
  id: `created:${childId}`,
  childThreadId: childId,
  kind: "orchestrator_acceptance",
  source: "orchestrator-accepted",
  status: "accepted",
  title: "Child thread created",
  detail: "goal",
  createdAt: past,
});

// The loop as the app saved it before the fix: queued, monitoring, due long ago.
const staleLoop: OrchestrationSupervisionLoop = {
  id: "loop",
  status: "monitoring",
  gate: "continue",
  intervalMs: 60_000,
  iterationCount: 5_332,
  lastCheckedAt: past,
  nextRunAt: past,
  reason: "Child queued; waiting for the run to start.",
  lastChildStatus: "queued",
};

function child(id: string, ran: boolean | "command"): OrchestrationChildThread {
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId: "parent",
    childWorkspaceId: "ws",
    childSessionId: id,
    title: id,
    goal: id,
    status: "queued",
    latestTranscript: id,
    transcript: [],
    evidence:
      ran === "command"
        ? [commandRecord(id), createdRecord(id)]
        : ran
          ? [workerReport(id), createdRecord(id)]
          : [createdRecord(id)],
    supervisionLoop: { ...staleLoop, id: `loop-${id}` },
    createdAt: past,
    updatedAt: past,
  };
}

/** The app right after a restart: children read from disk, no child transcript loaded. */
function restarted(
  children: readonly OrchestrationChildThread[],
  archived: readonly string[] = [],
) {
  let current = children;
  const sessions = ["parent", ...children.map((entry) => entry.childSessionId)].map(
    (id) =>
      ({
        id,
        title: id,
        status: "idle",
        updatedAt: past,
        preview: "",
        ...(archived.includes(id) ? { archivedAt: past } : {}),
      }) as unknown as SessionRecord,
  );
  const workspaces = [
    { id: "ws", name: "ws", path: "/ws", kind: "primary", sessions } as unknown as WorkspaceRecord,
  ];
  const archiveWrites: string[] = [];
  const parentMessages: string[] = [];
  const host = {
    deliverBackgroundInstruction: async (_ref: SessionRef, text: string) => {
      parentMessages.push(text);
      return undefined;
    },
    initialize: async () => undefined,
    orchestrationChildren: () => current,
    orchestrationState: () => ({ workspaces, orchestrationChildren: current }),
    replaceOrchestrationChildren: (next: readonly OrchestrationChildThread[]) => {
      current = next;
    },
    archiveOrderUnder: (ref: SessionRef) =>
      current
        .filter((entry) => entry.parentSessionId === ref.sessionId)
        .map((entry) => ({ workspaceId: entry.childWorkspaceId, sessionId: entry.childSessionId })),
    beginArchiving: () => undefined,
    endArchiving: () => undefined,
    sessionFromState: (ref: SessionRef) => sessions.find((entry) => entry.id === ref.sessionId),
    ensureSessionReady: async () => undefined,
    lastRunOutcome: () => undefined,
    archiveIdleSession: async (ref: SessionRef) => {
      archiveWrites.push(ref.sessionId);
    },
    turnStartPending: () => false,
    getQueuedComposerMessages: () => [],
    transcriptFor: () => [],
    transcriptForKey: () => [],
    isTranscriptLoaded: () => false,
    schedulePersistUiState: () => undefined,
    persistUiState: async () => undefined,
    emit: () => undefined,
  };
  const owner = createOrchestrationOwner(
    host as unknown as Parameters<typeof createOrchestrationOwner>[0],
  );
  return { owner, children: () => current, archiveWrites, parentMessages };
}

test("a child that finished before a restart lists as complete", () => {
  const app = restarted([child("done", true)]);
  const listed = app.owner.listThreadsToolResult(parentRef).details.threads ?? [];
  expect(listed.find((entry) => entry.threadId === "done")).toMatchObject({ status: "complete" });
});

test("a child whose only start evidence is a command lists as complete after a restart", () => {
  const app = restarted([child("tools", "command")]);
  const listed = app.owner.listThreadsToolResult(parentRef).details.threads ?? [];
  expect(listed.find((entry) => entry.threadId === "tools")).toMatchObject({ status: "complete" });
});

test("a child that never started stays queued after a restart", () => {
  const app = restarted([child("fresh", false)]);
  const listed = app.owner.listThreadsToolResult(parentRef).details.threads ?? [];
  expect(listed.find((entry) => entry.threadId === "fresh")).toMatchObject({ status: "queued" });
});

test("no supervision loop ticks for finished or archived children after a restart", async () => {
  const app = restarted(
    [child("done", true), child("archived-done", true), child("archived-fresh", false)],
    ["archived-done", "archived-fresh"],
  );
  app.owner.reconcileDueSupervisionLoops();
  await app.owner.childNoticesSettled();
  expect(app.parentMessages).toEqual([]);
  expect(nextSupervisionRunAt(app.children())).toBeUndefined();
  const loops = Object.fromEntries(
    app.children().map((entry) => [entry.id, entry.supervisionLoop]),
  );
  expect(loops["done"]).toMatchObject({ gate: "wake" });
  for (const id of ["archived-done", "archived-fresh"]) {
    expect(loops[id]).toMatchObject({ status: "stopped", gate: "stop" });
    expect(loops[id]?.nextRunAt).toBeUndefined();
  }
});

test("a child that finished before a restart can be archived", async () => {
  const app = restarted([child("done", true)]);
  const result = await app.owner.archiveChildThreadsToolResult(parentRef, ["done"]);
  expect(result.details.skipped).toEqual([]);
  expect(app.archiveWrites).toEqual(["done"]);
});
