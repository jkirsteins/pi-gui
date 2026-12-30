import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type SessionExtensionDialogRecord,
  type SessionRecord,
} from "../../contracts/desktop-state";
import { EMPTY_LEAD_DECISION_SETTINGS, withDecisionDefault } from "../../contracts/lead-decisions";
import type { WorkflowView } from "../../contracts/workflows";
import { notificationTarget, threadCards } from "../../contracts/workflow-cards";
import { buildThreadSidebarModel, type ThreadListEntry } from "../../contracts/thread-groups";

const WS = "ws";
const ref = (sessionId: string) => ({ workspaceId: WS, sessionId });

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

const ask = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "select",
  requestId,
  title: "Which database?\n\nBoth work.",
  options: ["Postgres", "SQLite"],
  askUser: true,
});
const confirm = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "confirm",
  requestId,
  title: "Approve design: A",
  message: "Design A is ready.",
});

const prompt = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "input",
  requestId,
  title: "Name it",
});

function buildState(): DesktopAppState {
  const workflow: WorkflowView = {
    id: "w",
    workspaceId: WS,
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
        lead: ref("L"),
      },
    ],
  };
  const dialogs = (...pendingDialogs: SessionExtensionDialogRecord[]) => ({
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs,
  });
  const base = createEmptyDesktopAppState();
  return {
    ...base,
    workspaces: [
      {
        id: WS,
        name: "proj",
        path: "/tmp/proj",
        lastOpenedAt: "2026-01-01T00:00:00.000Z",
        kind: "primary",
        isGitRepository: true,
        usesOpenSpec: false,
        sessions: [session("T", "Plain"), session("W", "Workflow"), session("L", "Lead")],
      },
    ],
    workspaceOrder: [WS],
    workflows: [workflow],
    sessionExtensionUiBySession: {
      [`${WS}:T`]: dialogs(ask("t1"), confirm("t2")),
      [`${WS}:L`]: dialogs(confirm("l1"), ask("l2"), prompt("l4")),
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

test("a thread outside a workflow keeps its own cards and waiting mark", () => {
  const state = buildState();
  const model = buildThreadSidebarModel(state);
  const entries = model.workspaceGroups.flatMap((group) => group.threads);
  const awaiting = (id: string) => {
    const entry = entryOf(entries, id);
    if (!entry) throw new Error(`The sidebar model has no entry for ${id}`);
    return entry.awaitingAnswer === true;
  };

  const own = threadCards(state, ref("T"));
  expect(own.map((card) => [card.owner, card.dialog.requestId, card.subtask])).toEqual([
    [ref("T"), "t1", undefined],
    [ref("T"), "t2", undefined],
  ]);
  expect(awaiting("T")).toBe(true);
  expect(notificationTarget(state, ref("T"), ask("t1") as never)).toEqual(ref("T"));
  expect(notificationTarget(state, ref("T"), confirm("t2") as never)).toEqual(ref("T"));

  expect(threadCards(state, ref("L"))).toEqual([]);
  expect(awaiting("L")).toBe(false);
  // A choice or a confirmation of a lead goes to the workflow thread's agent, so only the text
  // prompt shows there.
  const shown = threadCards(state, ref("W"));
  const subtask = { taskId: "TASK-1.2", title: "Second" };
  expect(shown.map((card) => [card.owner, card.dialog.requestId, card.subtask])).toEqual([
    [ref("L"), "l4", subtask],
  ]);
  expect(awaiting("W")).toBe(true);
  expect(notificationTarget(state, ref("L"), confirm("l1") as never)).toBeUndefined();
  expect(notificationTarget(state, ref("L"), ask("l2") as never)).toBeUndefined();
  expect(notificationTarget(state, ref("L"), prompt("l4") as never)).toEqual(ref("W"));

  const leadDecides: DesktopAppState = {
    ...state,
    leadDecisions: withDecisionDefault(EMPTY_LEAD_DECISION_SETTINGS, WS, "question", "lead"),
  };
  expect(threadCards(leadDecides, ref("W")).map((card) => card.dialog.requestId)).toEqual(["l4"]);
  expect(notificationTarget(leadDecides, ref("L"), confirm("l1") as never)).toBeUndefined();
  const design = { ...confirm("l3"), decisionType: "design" };
  expect(notificationTarget(leadDecides, ref("L"), design as never)).toBeUndefined();
});
