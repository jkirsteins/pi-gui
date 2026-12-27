import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type SessionExtensionDialogRecord,
  type SessionRecord,
} from "../../contracts/desktop-state";
import { withThreadDecision } from "../../contracts/lead-decisions";
import { buildThreadSidebarModel, type ThreadListEntry } from "../../contracts/thread-groups";
import type { WorkflowView } from "../../contracts/workflows";
import { threadCards } from "../../contracts/workflow-cards";

const TW = "ws-task";
const PW = "ws-plain";
const EW = "ws-epic";
const ref = (workspaceId: string, sessionId: string) => ({ workspaceId, sessionId });

function session(id: string, title: string): SessionRecord {
  return {
    id,
    title,
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const choose = (
  requestId: string,
  title = "Allow a forced git command?",
): SessionExtensionDialogRecord => ({
  kind: "select",
  requestId,
  title,
  options: ["Allow once", "Refuse"],
});
const confirm = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "confirm",
  requestId,
  title: "Drop the branch?",
  message: "It is merged.",
});
const text = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "input",
  requestId,
  title: "Name it",
});

function link(
  parent: [string, string],
  child: [string, string],
  role?: ChildThreadLink["role"],
): ChildThreadLink {
  return {
    id: `${parent[1]}-${child[1]}`,
    parentWorkspaceId: parent[0],
    parentSessionId: parent[1],
    childWorkspaceId: child[0],
    childSessionId: child[1],
    title: child[1],
    status: "running",
    ...(role ? { role } : {}),
  } as ChildThreadLink;
}

function buildState(): DesktopAppState {
  const workflow: WorkflowView = {
    id: "w",
    workspaceId: EW,
    sessionId: "W",
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 3,
    nodes: [
      {
        taskId: "TASK-1.2",
        title: "Second",
        ordinal: 1,
        waitsOn: [],
        status: "running",
        lead: ref(EW, "L"),
      },
    ],
  };
  const dialogs = (...pendingDialogs: SessionExtensionDialogRecord[]) => ({
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs,
  });
  const workspace = (id: string, kind: "primary" | "worktree", sessions: SessionRecord[]) => ({
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind,
    isGitRepository: true,
    usesOpenSpec: kind === "worktree",
    ...(kind === "worktree" ? { rootWorkspaceId: "root" } : {}),
    sessions,
  });
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace(TW, "worktree", [
        session("T", "Task"),
        session("R", "Review"),
        session("H", "Check the log"),
      ]),
      workspace(PW, "primary", [session("P", "Plain"), session("PC", "Plain child")]),
      workspace(EW, "primary", [
        session("W", "Workflow"),
        session("L", "Lead"),
        session("I", "Impl"),
        session("IH", "Read the docs"),
      ]),
    ],
    workspaceOrder: [TW, PW, EW],
    workflows: [workflow],
    childThreadLinks: [
      link([TW, "T"], [TW, "R"], "reviewer"),
      link([TW, "R"], [TW, "H"]),
      link([PW, "P"], [PW, "PC"]),
      link([EW, "L"], [EW, "I"], "implementer"),
      link([EW, "I"], [EW, "IH"]),
    ],
    sessionExtensionUiBySession: {
      [`${TW}:T`]: dialogs(confirm("t1")),
      [`${TW}:R`]: dialogs(choose("r1"), text("r2")),
      [`${TW}:H`]: dialogs(choose("h1")),
      [`${PW}:PC`]: dialogs(choose("p1")),
      [`${EW}:L`]: dialogs(confirm("l1")),
      [`${EW}:IH`]: dialogs(choose("ih1")),
    },
  } as DesktopAppState;
}

function entryOf(
  entries: readonly ThreadListEntry[],
  sessionId: string,
): ThreadListEntry | undefined {
  for (const entry of entries) {
    if (entry.session.id === sessionId) return entry;
    const nested = entryOf(entry.children ?? [], sessionId);
    if (nested) return nested;
  }
  return undefined;
}

const shown = (state: DesktopAppState, workspaceId: string, sessionId: string) =>
  threadCards(state, ref(workspaceId, sessionId)).map((card) => [
    card.dialog.requestId,
    card.owner.sessionId,
    card.from,
    card.subtask ? `${card.subtask.taskId} ${card.subtask.title}` : undefined,
  ]);

test("a sub-thread card shows at its entry point", () => {
  const state = buildState();
  expect(shown(state, TW, "T")).toEqual([
    ["t1", "T", undefined, undefined],
    ["r1", "R", "Reviewer", undefined],
    ["r2", "R", "Reviewer", undefined],
    ["h1", "H", "Check the log", undefined],
  ]);
  const entries = buildThreadSidebarModel(state).workspaceGroups.flatMap((group) => group.threads);
  expect(entryOf(entries, "T")?.awaitingAnswer).toBe(true);
  expect(shown(state, TW, "R")).toEqual([
    ["r1", "R", undefined, undefined],
    ["r2", "R", undefined, undefined],
  ]);
  expect(shown(state, TW, "H")).toEqual([["h1", "H", undefined, undefined]]);
  expect(shown(state, PW, "P")).toEqual([]);
  expect(shown(state, PW, "PC")).toEqual([["p1", "PC", undefined, undefined]]);
  expect(shown(state, EW, "W")).toEqual([
    ["l1", "L", undefined, "TASK-1.2 Second"],
    ["ih1", "IH", "Read the docs", "TASK-1.2 Second"],
  ]);
  expect(shown(state, EW, "L")).toEqual([]);
  expect(shown(state, EW, "I")).toEqual([]);
  expect(shown(state, EW, "IH")).toEqual([["ih1", "IH", undefined, undefined]]);

  const pinnedT: DesktopAppState = {
    ...state,
    leadDecisions: withThreadDecision(state.leadDecisions, `${TW}:T`, "subthread_card", "lead"),
  };
  expect(shown(pinnedT, TW, "T").map((card) => card[0])).toEqual(["t1", "r2"]);
  expect(shown(pinnedT, TW, "R").map((card) => card[0])).toEqual(["r1", "r2"]);

  let pinnedW = withThreadDecision(state.leadDecisions, `${EW}:W`, "subthread_card", "lead");
  pinnedW = withThreadDecision(pinnedW, `${EW}:L`, "subthread_card", "ask");
  const epic: DesktopAppState = { ...state, leadDecisions: pinnedW };
  expect(shown(epic, EW, "W").map((card) => card[0])).toEqual(["l1"]);
  expect(shown(epic, EW, "IH").map((card) => card[0])).toEqual(["ih1"]);
});
