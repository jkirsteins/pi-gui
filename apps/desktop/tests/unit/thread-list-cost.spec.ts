// Time limits fail on a loaded machine, so these count the work instead.
import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type SessionRecord,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { threadListCounters } from "../../contracts/thread-list-facts";
import {
  buildThreadSidebarModel,
  sessionThreadKey,
  type ThreadListEntry,
  type ThreadSidebarModel,
} from "../../contracts/thread-groups";
import type { WorkflowView } from "../../contracts/workflows";
import { projectThreads } from "../../electron/remote/phone-projection";

const NOW_MS = Date.parse("2026-09-21T15:00:00.000Z");
const WORKTREES = 100;
const THREADS_PER_WORKTREE = 10;

function session(id: string, index: number): SessionRecord {
  return {
    id,
    title: `[Build] TASK-${index}: a thread title of a usual length`,
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
    updatedAt: new Date(NOW_MS - index * 60_000).toISOString(),
  };
}

function workspace(id: string, extra: Partial<WorkspaceRecord>): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/x/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [],
    ...extra,
  };
}

/** 1,000 threads in 100 task worktrees, 500 child links and 40 workflows. */
function largeState(): DesktopAppState {
  const worktrees = Array.from({ length: WORKTREES }, (_, tree) =>
    workspace(`00000000-0000-4000-8000-${String(tree).padStart(12, "0")}`, {
      kind: "worktree",
      rootWorkspaceId: "root",
      usesOpenSpec: true,
      sessions: Array.from({ length: THREADS_PER_WORKTREE }, (_, place) => {
        const index = tree * THREADS_PER_WORKTREE + place;
        return session(`11111111-0000-4000-8000-${String(index).padStart(12, "0")}`, index);
      }),
    }),
  );
  const childThreadLinks = worktrees.flatMap((tree) =>
    tree.sessions.slice(1, 6).map((child, place): ChildThreadLink => ({
      id: `l-${child.id}`,
      parentWorkspaceId: tree.id,
      parentSessionId: tree.sessions[0]!.id,
      childWorkspaceId: tree.id,
      childSessionId: child.id,
      title: child.title,
      status: "running",
      ...(place < 4
        ? { role: (["designer", "implementer", "reviewer", "babysitter"] as const)[place] }
        : {}),
    })),
  );
  const workflows = worktrees.slice(0, 40).map((tree, index): WorkflowView => ({
    id: `w${index}`,
    workspaceId: tree.id,
    sessionId: tree.sessions[6]!.id,
    parentTaskId: `TASK-${index}`,
    title: `Epic ${index}`,
    status: "running",
    concurrency: 3,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    nodes: [7, 8, 9].map((place, ordinal) => ({
      taskId: `TASK-${index}.${ordinal + 1}`,
      title: "A subtask",
      ordinal,
      waitsOn: [],
      status: "running" as const,
      lead: { workspaceId: tree.id, sessionId: tree.sessions[place]!.id },
    })),
  }));
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [workspace("root", { usesOpenSpec: true }), ...worktrees],
    workspaceOrder: ["root"],
    worktreesByWorkspace: {
      root: worktrees.map((tree) => ({
        id: `wt-${tree.id}`,
        rootWorkspaceId: "root",
        linkedWorkspaceId: tree.id,
        name: tree.name,
        path: tree.path,
        status: "ready" as const,
        updatedAt: "2026-01-01T00:00:00.000Z",
        branchName: `b/${tree.id}`,
      })),
    },
    childThreadLinks,
    workflows,
  };
}

/** The state after a push that changes one thread. */
function changed(state: DesktopAppState, id: string, patch: Partial<SessionRecord>) {
  return {
    ...state,
    workspaces: state.workspaces.map((entry) =>
      entry.sessions.some((thread) => thread.id === id)
        ? {
            ...entry,
            sessions: entry.sessions.map((thread) =>
              thread.id === id ? { ...thread, ...patch } : thread,
            ),
          }
        : entry,
    ),
  };
}

const rows = (model: ThreadSidebarModel) =>
  new Map<string, ThreadListEntry>(
    [...model.recencyOrder, ...model.archivedThreads].map((entry) => [
      sessionThreadKey(entry),
      entry,
    ]),
  );

test("a push of 1,000 threads costs one core call or none", () => {
  const state = largeState();
  expect(state.workspaces.flatMap((entry) => entry.sessions)).toHaveLength(1_000);
  expect(state.childThreadLinks).toHaveLength(500);
  expect(state.workflows).toHaveLength(40);
  const count = () => threadListCounters.coreCalls;

  let before = count();
  const first = buildThreadSidebarModel(state, NOW_MS);
  expect(count() - before).toBe(1);
  expect(first.recencyOrder).not.toHaveLength(0);
  expect(threadListCounters.factsBytes).toBeLessThanOrEqual(320_000);

  // A worker under a task lead starts to run.
  const target = state.workspaces[1]!.sessions[1]!.id;
  const running = changed(state, target, { status: "running" });
  before = count();
  const second = buildThreadSidebarModel(running, NOW_MS, first);
  expect(count() - before).toBe(0);
  const old = rows(first);
  const replaced = [...rows(second)]
    .filter(([key, entry]) => old.get(key) !== entry)
    .map(([key]) => key);
  const above: string[] = [];
  for (
    let key: string | undefined = `${state.workspaces[1]!.id}:${target}`;
    key;
    key = rows(second).get(key)?.parentKey
  ) {
    above.push(key);
  }
  expect(above.length).toBeGreaterThan(1);
  expect(replaced.sort()).toEqual(above.sort());

  before = count();
  buildThreadSidebarModel(changed(running, target, { title: "Another title" }), NOW_MS, second);
  expect(count() - before).toBe(1);

  before = threadListCounters.treeBuilds;
  projectThreads(state);
  expect(threadListCounters.treeBuilds - before).toBeLessThanOrEqual(4);
});
