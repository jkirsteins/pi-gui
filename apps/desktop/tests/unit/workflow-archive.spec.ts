import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { WorkflowNode, WorkflowRecord } from "../../contracts/workflows";
import { withArchivedSessions } from "../../electron/conversation/app-store-session-state";
import type { WorkspaceRecord } from "../../contracts/desktop-state";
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
    ownsTaskFolders: () => false,
    runClosingTurn: async () => undefined,
    beginClosingTurn: () => false,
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
    isArchiving: () => false,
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
    openDialogThreads: () => [],
    decidesPlanChanges: () => false,
    cardRoute: () => undefined,
    appendNote: async () => undefined,
    appendNoteOnce: async () => true,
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
      return true;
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

test("a lead whose start resolves while the workflow archive is in progress is archived and gets no brief", async () => {
  const { project } = makeRepo();
  const leadPath = mkdtempSync(join(tmpdir(), "workflow-archive-open-"));
  let records: WorkflowRecord[] = [
    {
      ...record([
        {
          taskId: "A",
          title: "A",
          ordinal: 1,
          waitsOn: [],
          status: "running",
          lead: { ...ref("lead-a"), path: leadPath },
        },
        node("B", 2),
      ]),
      workspaceId: ws,
      sessionId: "wf",
    },
  ];
  const sessions = new Map(
    ["wf", "lead-a", "worker-a"].map((id) => [
      id,
      { id, status: "idle", archivedAt: undefined as string | undefined },
    ]),
  );
  const archiving = new Set<string>();
  const key = (target: SessionRef) => `${target.workspaceId}:${target.sessionId}`;
  const gate = () => {
    let open!: () => void;
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    let reached!: () => void;
    const arrived = new Promise<void>((resolve) => {
      reached = resolve;
    });
    return { open, opened, reached, arrived };
  };
  const workerStop = gate();
  const leadStart = gate();
  const delivered: string[] = [];
  const link = {
    parentWorkspaceId: ws,
    parentSessionId: "lead-a",
    childWorkspaceId: ws,
    childSessionId: "worker-a",
  };
  let owner!: ReturnType<typeof createWorkflowOwner>;
  const state = () => ({
    workspaces: [{ id: ws, sessions: [...sessions.values()] }],
    childThreadLinks: [link],
    workflows: owner.views(),
  });
  const store = {
    initialize: async () => undefined,
    workspaceState: state,
    withErrorHandling: (fn: () => Promise<unknown>) => fn(),
    runSlowStep: <T>(_lane: string, work: () => Promise<T>) => work(),
    beginArchiving: (target: SessionRef) => archiving.add(key(target)),
    endArchiving: (target: SessionRef) => archiving.delete(key(target)),
    markArchiving: () => undefined,
    clearArchivePending: () => undefined,
    clearPendingAutoTitle: () => undefined,
    settleQuickAnswer: () => undefined,
    unpinSession: () => undefined,
    retireOwnedWorktree: () => undefined,
    ownsTaskFolders: () => false,
    runClosingTurn: async () => undefined,
    beginClosingTurn: () => false,
    stopThreadRunIfBusy: async (target: SessionRef) => {
      if (target.sessionId !== "worker-a") return;
      workerStop.reached();
      await workerStop.opened;
    },
    cancelPendingDialogsForSession: async () => undefined,
    deleteScheduledTasksOfThreads: async () => undefined,
    refreshState: async () => state(),
    driver: {
      archiveSession: async (target: SessionRef) => {
        sessions.get(target.sessionId)!.archivedAt = "now";
      },
      archiveSessionIfIdle: async (target: SessionRef) => {
        sessions.get(target.sessionId)!.archivedAt = "now";
      },
    },
  };
  const workspace = createWorkspaceOwner(store as unknown as WorkspaceOwnerHost);
  owner = createWorkflowOwner({
    ...fakeHost(records, project).host,
    workflows: () => records,
    saveWorkflows: async (next) => {
      records = [...next];
    },
    isArchived: (target) =>
      !sessions.get(target.sessionId) || Boolean(sessions.get(target.sessionId)?.archivedAt),
    isArchiving: (target) => archiving.has(key(target)),
    startLead: async () => {
      leadStart.reached();
      await leadStart.opened;
      sessions.set("new-lead", { id: "new-lead", status: "idle", archivedAt: undefined });
      return { ref: ref("new-lead"), path: project };
    },
    archiveLead: (target) => workspace.archiveFinishedLead(target),
    deliver: async (target) => {
      delivered.push(target.sessionId);
    },
  });

  const tick = owner.tick();
  await leadStart.arrived;
  const archive = workspace.archiveSession(ref("wf"));
  await workerStop.arrived;
  leadStart.open();
  await tick;
  workerStop.open();
  await archive;

  expect(delivered).not.toContain("new-lead");
  expect(sessions.get("new-lead")!.archivedAt).toBeTruthy();
});

test("a finished lead whose archive is in progress is not marked archived", async () => {
  let records: WorkflowRecord[] = [
    {
      id: "w",
      workspaceId: ws,
      sessionId: "wf",
      projectWorkspaceId: "project",
      parentTask: "TASK-1",
      parentTitle: "Epic",
      concurrency: 3,
      nodes: [finishedLead("TASK-1.2", 1, "lead-2")],
    },
  ];
  let archiving = true;
  const archiveCalls: SessionRef[] = [];
  const owner = createWorkflowOwner({
    ...fakeHost(records, "/nowhere").host,
    workflows: () => records,
    saveWorkflows: async (next) => {
      records = [...next];
    },
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => archiving,
    archiveLead: async (target) => {
      archiveCalls.push(target);
      return true;
    },
  });
  const marked = () => records[0]!.nodes[0]!.leadArchived === true;

  await owner.tick();
  expect(marked()).toBe(false);
  expect(archiveCalls).toEqual([]);

  archiving = false;
  await owner.tick();
  await owner.tick();
  expect(archiveCalls).toEqual([ref("lead-2")]);
  expect(marked()).toBe(true);
});

test("a finished lead whose closing turn is still going is archived by a later pass", async () => {
  let records: WorkflowRecord[] = [
    {
      id: "w",
      workspaceId: ws,
      sessionId: "wf",
      projectWorkspaceId: "project",
      parentTask: "TASK-1",
      parentTitle: "Epic",
      concurrency: 3,
      nodes: [finishedLead("TASK-1.2", 1, "lead-2")],
    },
  ];
  let closing = true;
  const begun: string[] = [];
  const archived: string[] = [];
  const workspace = createWorkspaceOwner({
    initialize: async () => undefined,
    workspaceState: () => ({ workspaces: [{ id: ws, sessions: [] }], childThreadLinks: [] }),
    beginClosingTurn: (target: SessionRef) => {
      begun.push(target.sessionId);
      return closing;
    },
    runClosingTurn: async () => undefined,
    retireOwnedWorktree: () => undefined,
    deleteScheduledTasksOfThreads: async () => undefined,
    clearPendingAutoTitle: () => undefined,
    unpinSession: () => undefined,
    refreshState: async () => ({}),
    driver: {
      archiveSessionIfIdle: async (target: SessionRef) => {
        archived.push(target.sessionId);
      },
    },
  } as unknown as WorkspaceOwnerHost);
  const owner = createWorkflowOwner({
    ...fakeHost(records, "/nowhere").host,
    workflows: () => records,
    saveWorkflows: async (next) => {
      records = [...next];
    },
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    archiveLead: (target, options) => workspace.archiveFinishedLead(target, options),
  });
  const marked = () => records[0]!.nodes[0]!.leadArchived === true;

  await owner.tick();
  expect(begun).toEqual(["lead-2"]);
  expect(archived).toEqual([]);
  expect(marked()).toBe(false);

  closing = false;
  await owner.tick();
  expect(archived).toEqual(["lead-2"]);
  expect(marked()).toBe(true);
});

for (const failing of ["alpha", undefined]) {
  test(`a refresh that fails after ${failing ? "a failed" : "an"} archive lists no archived thread as active`, async () => {
    let state = {
      workspaces: [
        { id: ws, sessions: [{ id: "alpha" }, { id: "worker" }] },
      ] as unknown as WorkspaceRecord[],
      childThreadLinks: [
        {
          parentWorkspaceId: ws,
          parentSessionId: "alpha",
          childWorkspaceId: ws,
          childSessionId: "worker",
        },
      ],
    };
    const activeWhenCleared: string[] = [];
    const store = {
      initialize: async () => undefined,
      workspaceState: () => state,
      withErrorHandling: (fn: () => Promise<unknown>) => fn(),
      runSlowStep: <T>(_lane: string, work: () => Promise<T>) => work(),
      beginArchiving: () => undefined,
      endArchiving: () => undefined,
      markArchiving: () => undefined,
      clearArchivePending: () => {
        for (const session of state.workspaces[0]!.sessions)
          if (!session.archivedAt) activeWhenCleared.push(session.id);
      },
      noteArchived: (threads: readonly SessionRef[]) => {
        state = { ...state, workspaces: withArchivedSessions(state.workspaces, threads, "now") };
      },
      clearPendingAutoTitle: () => undefined,
      settleQuickAnswer: () => undefined,
      unpinSession: () => undefined,
      retireOwnedWorktree: () => undefined,
      ownsTaskFolders: () => false,
      runClosingTurn: async () => undefined,
      beginClosingTurn: () => false,
      stopThreadRunIfBusy: async () => undefined,
      cancelPendingDialogsForSession: async () => undefined,
      deleteScheduledTasksOfThreads: async () => undefined,
      refreshState: async () => {
        throw new Error("refresh failed");
      },
      driver: {
        archiveSession: async (target: SessionRef) => {
          if (target.sessionId === failing) throw new Error("archive failed");
        },
      },
    };
    const workspace = createWorkspaceOwner(store as unknown as WorkspaceOwnerHost);
    await expect(workspace.archiveSession(ref("alpha"))).rejects.toThrow(
      failing ? "archive failed" : "refresh failed",
    );
    expect(activeWhenCleared).toEqual(failing ? ["alpha"] : []);
  });
}
