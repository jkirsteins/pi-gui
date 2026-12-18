import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import { createWorkflowOwner } from "../../electron/workflows/app-store-workflows";
import { fakeHost, makeRepo, node, record } from "../helpers/workflow-runner-fixture";
import {
  createWorkspaceOwner,
  type WorkspaceOwnerHost,
} from "../../electron/workspace/app-store-workspace";

const ws = "ws";
const ref = (sessionId: string): SessionRef => ({ workspaceId: ws, sessionId });

function finishedLead(taskId: string, ordinal: number, sessionId: string): WorkflowNode {
  const path = mkdtempSync(join(tmpdir(), "workflow-archive-"));
  mkdirSync(join(path, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  writeFileSync(
    join(path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "done" }),
  );
  return {
    taskId,
    title: taskId,
    ordinal,
    waitsOn: [],
    status: "merged",
    lead: { ...ref(sessionId), path },
  };
}

test("a lead archive that fails or finds the lead busy is tried again later", async () => {
  let records: WorkflowRecord[] = [
    {
      id: "w",
      workspaceId: ws,
      sessionId: "wf",
      projectWorkspaceId: "project",
      parentTask: "TASK-1",
      parentTitle: "Epic",
      concurrency: 3,
      nodes: [finishedLead("TASK-1.2", 1, "lead-2"), finishedLead("TASK-1.3", 2, "lead-3")],
    },
  ];
  const sessions = new Map(
    ["lead-2", "lead-3", "worker-2", "worker-3"].map((id) => [
      id,
      { id, status: "idle", archivedAt: undefined as string | undefined },
    ]),
  );
  const link = (parent: string, child: string) => ({
    parentWorkspaceId: ws,
    parentSessionId: parent,
    childWorkspaceId: ws,
    childSessionId: child,
  });
  const stopped: string[] = [];
  let failNext = true;
  const state = () => ({
    workspaces: [{ id: ws, sessions: [...sessions.values()] }],
    childThreadLinks: [link("lead-2", "worker-2"), link("lead-3", "worker-3")],
  });
  const store = {
    initialize: async () => undefined,
    workspaceState: state,
    clearPendingAutoTitle: () => undefined,
    settleQuickAnswer: () => undefined,
    retireOwnedWorktree: () => undefined,
    unpinSession: () => undefined,
    stopThreadRunIfBusy: async (target: SessionRef) => {
      stopped.push(target.sessionId);
    },
    cancelPendingDialogsForSession: async () => undefined,
    deleteScheduledTasksOfThreads: async () => undefined,
    refreshState: async () => state(),
    driver: {
      archiveSession: async (target: SessionRef) => {
        sessions.get(target.sessionId)!.archivedAt = "now";
        // The lead starts a run while its worker is being archived.
        if (target.sessionId === "worker-3") sessions.get("lead-3")!.status = "running";
      },
      archiveSessionIfIdle: async (target: SessionRef) => {
        const session = sessions.get(target.sessionId)!;
        if (session.status === "running") throw new Error("The thread is running.");
        if (target.sessionId === "lead-2" && failNext) {
          failNext = false;
          throw new Error("write failed");
        }
        session.archivedAt = "now";
      },
    },
  };
  const workspace = createWorkspaceOwner(store as unknown as WorkspaceOwnerHost);
  const owner = createWorkflowOwner({
    workflows: () => records,
    saveWorkflows: async (next) => {
      records = [...next];
    },
    workspacePath: () => undefined,
    isArchived: (target) => Boolean(sessions.get(target.sessionId)?.archivedAt),
    isPaused: () => false,
    isRunning: (target) => sessions.get(target.sessionId)?.status === "running",
    archiveLead: (target) => workspace.archiveFinishedLead(target),
    threadTitle: () => "Epic",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async () => undefined,
    publishWorkflows: () => undefined,
    pendingDialogs: () => [],
    appendQuestionRecord: async () => undefined,
    respond: async () => undefined,
  });
  const marked = (taskId: string) =>
    records[0]!.nodes.find((node) => node.taskId === taskId)!.leadArchived === true;
  const archived = (id: string) => sessions.get(id)!.archivedAt !== undefined;

  await owner.tick();
  expect(archived("lead-2")).toBe(false);
  expect(marked("TASK-1.2")).toBe(false);

  await owner.tick();
  expect(archived("lead-2")).toBe(true);
  expect(marked("TASK-1.2")).toBe(true);

  expect(stopped).not.toContain("lead-3");
  expect(stopped).not.toContain("lead-2");
  expect(archived("lead-3")).toBe(false);
  expect(marked("TASK-1.3")).toBe(false);
  expect(archived("worker-3")).toBe(true);
});

test("a lead created while its workflow is archived is archived at once and gets no brief", async () => {
  const { project } = makeRepo();
  const archivedLeads: SessionRef[] = [];
  const delivered: SessionRef[] = [];
  const fake = fakeHost([record([node("A", 1)])], project, {
    startLead: async () => {
      fake.state.archived = true;
      return { ref: ref("new-lead"), path: project };
    },
    archiveLead: async (target) => {
      archivedLeads.push(target);
    },
    deliver: async (target) => {
      delivered.push(target);
    },
  });
  await createWorkflowOwner(fake.host).tick();
  expect(archivedLeads).toEqual([ref("new-lead")]);
  expect(delivered).toEqual([]);
  expect(fake.state.workflows[0]!.nodes[0]!.status).toBe("waiting");
});
