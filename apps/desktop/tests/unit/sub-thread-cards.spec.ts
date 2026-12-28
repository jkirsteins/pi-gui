import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type SessionExtensionDialogRecord,
  type SessionRecord,
} from "../../contracts/desktop-state";
import { EMPTY_LEAD_DECISION_SETTINGS, withThreadDecision } from "../../contracts/lead-decisions";
import { buildThreadSidebarModel, type ThreadListEntry } from "../../contracts/thread-groups";
import type { HostUiResponse, QuestionRecordWrite, SessionRef } from "@pi-gui/session-driver";
import type { WorkflowRecord, WorkflowView } from "../../contracts/workflows";
import { cardDecisionType, threadCards } from "../../contracts/workflow-cards";
import {
  createWorkflowOwner,
  type WorkflowOwnerHost,
} from "../../electron/workflows/app-store-workflows";
import {
  cardRoutingFake,
  session as fakeSession,
  workspace as fakeWorkspace,
} from "./card-routing-fake";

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
    leadDecisions: withThreadDecision(state.leadDecisions, `${TW}:T`, "question", "lead"),
  };
  expect(shown(pinnedT, TW, "T").map((card) => card[0])).toEqual(["t1", "r2"]);
  expect(shown(pinnedT, TW, "R").map((card) => card[0])).toEqual(["r1", "r2"]);

  let pinnedW = withThreadDecision(state.leadDecisions, `${EW}:W`, "question", "lead");
  pinnedW = withThreadDecision(pinnedW, `${EW}:L`, "question", "ask");
  const epic: DesktopAppState = { ...state, leadDecisions: pinnedW };
  expect(shown(epic, EW, "W")).toEqual([]);
  expect(shown(epic, EW, "IH").map((card) => card[0])).toEqual(["ih1"]);
});

test("every card follows the row of its own type, whatever thread raised it", () => {
  const merge = (requestId: string): SessionExtensionDialogRecord => ({
    ...choose(requestId, "Merge the pull request?"),
    decisionType: "merge",
  });
  expect(cardDecisionType(merge("m"))).toBe("merge");
  expect(cardDecisionType({ ...confirm("c"), decisionType: "design" })).toBe("design");
  expect(cardDecisionType(choose("g"))).toBe("question");
  expect(cardDecisionType({ ...choose("a"), askUser: true })).toBe("question");
  expect(cardDecisionType(confirm("c"))).toBe("question");
  expect(cardDecisionType(text("i"))).toBe("question");
  expect(cardDecisionType({ ...choose("o"), decisionType: "subthread_card" })).toBe("question");

  const base = buildState();
  const dialogs = (...pendingDialogs: SessionExtensionDialogRecord[]) => ({
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs,
  });
  const state: DesktopAppState = {
    ...base,
    sessionExtensionUiBySession: {
      [`${TW}:T`]: dialogs(choose("tg")),
      [`${TW}:R`]: dialogs(merge("rm"), choose("rg"), confirm("rc"), text("ri")),
      [`${EW}:L`]: dialogs(merge("lm"), choose("lg"), confirm("lc"), text("li")),
      [`${EW}:I`]: dialogs(merge("im"), choose("ig")),
    },
  };
  const ids = (settings: DesktopAppState["leadDecisions"], workspaceId: string, id: string) =>
    shown({ ...state, leadDecisions: settings }, workspaceId, id).map((card) => card[0]);
  const none = state.leadDecisions;
  const pin = withThreadDecision;

  expect(ids(none, TW, "T")).toEqual(["tg", "rm", "rg", "rc", "ri"]);
  expect(ids(pin(none, `${TW}:T`, "merge", "lead"), TW, "T")).toEqual(["tg", "rg", "rc", "ri"]);
  expect(ids(pin(none, `${TW}:T`, "question", "lead"), TW, "T")).toEqual(["tg", "rm", "ri"]);
  expect(ids(pin(none, `${TW}:R`, "question", "lead"), TW, "T")).toEqual([
    "tg",
    "rm",
    "rg",
    "rc",
    "ri",
  ]);

  const all = ["lm", "lg", "lc", "li", "im", "ig"];
  expect(ids(none, EW, "W")).toEqual(all);
  expect(ids(pin(none, `${EW}:W`, "merge", "lead"), EW, "W")).toEqual(["lg", "lc", "li", "ig"]);
  expect(ids(pin(none, `${EW}:W`, "question", "lead"), EW, "W")).toEqual(["lm", "li", "im"]);
  let leadOnly = pin(none, `${EW}:L`, "question", "lead");
  leadOnly = pin(leadOnly, `${EW}:L`, "merge", "lead");
  expect(ids(leadOnly, EW, "W")).toEqual(all);
});

test("sub-thread cards are relayed once and answered only from their entry point", async () => {
  const E = "ws-e";
  const T = "ws-t";
  const U = "ws-u";
  const records: WorkflowRecord[] = [
    {
      id: "w",
      workspaceId: E,
      sessionId: "W",
      projectWorkspaceId: "project",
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
          lead: { workspaceId: E, sessionId: "L", path: "/tmp/L" },
        },
      ],
    },
  ];
  let settings = EMPTY_LEAD_DECISION_SETTINGS;
  settings = withThreadDecision(settings, `${E}:W`, "question", "lead");
  settings = withThreadDecision(settings, `${E}:L`, "question", "ask");
  settings = withThreadDecision(settings, `${T}:T`, "question", "lead");
  settings = withThreadDecision(settings, `${U}:U`, "question", "ask");

  const dialogs: Record<string, SessionExtensionDialogRecord[]> = {
    [`${E}:I`]: [choose("s1"), confirm("c1"), text("i1")],
    [`${T}:R`]: [choose("s2")],
    [`${U}:RU`]: [
      choose("s3"),
      { ...choose("m3", "Merge the pull request?"), decisionType: "merge" },
    ],
  };
  const keyOf = (of: SessionRef) => `${of.workspaceId}:${of.sessionId}`;
  const delivered: { ref: SessionRef; text: string }[] = [];
  const responded: { ref: SessionRef; response: HostUiResponse }[] = [];
  const notes: { ref: SessionRef; customType: string; text: string }[] = [];
  const recorded: { ref: SessionRef; write: QuestionRecordWrite }[] = [];
  const host: WorkflowOwnerHost = {
    workflows: () => records,
    saveWorkflows: async () => undefined,
    workspacePath: () => undefined,
    isArchived: () => false,
    isArchiving: () => false,
    isPaused: () => false,
    isRunning: () => false,
    archiveLead: async () => undefined,
    publishWorkflows: () => undefined,
    threadTitle: () => "Epic thread",
    startLead: async () => {
      throw new Error("not expected");
    },
    deliver: async (to, body) => {
      delivered.push({ ref: to, text: body });
    },
    pendingDialogs: (of) =>
      (dialogs[keyOf(of)] ?? []).filter(
        (dialog) => !responded.some((entry) => entry.response.requestId === dialog.requestId),
      ),
    ...cardRoutingFake({
      workflows: () => records,
      openThreads: () =>
        Object.keys(dialogs).map((key) => {
          const [workspaceId, sessionId] = key.split(":") as [string, string];
          return { workspaceId, sessionId };
        }),
      workspaces: () => [
        fakeWorkspace(
          E,
          "primary",
          ["W", "L", "I"].map((id) => fakeSession(id)),
        ),
        fakeWorkspace(
          T,
          "worktree",
          ["T", "R"].map((id) => fakeSession(id)),
        ),
        fakeWorkspace(
          U,
          "worktree",
          ["U", "RU"].map((id) => fakeSession(id)),
        ),
      ],
      links: () => [
        link([E, "L"], [E, "I"], "implementer"),
        link([T, "T"], [T, "R"], "reviewer"),
        link([U, "U"], [U, "RU"], "reviewer"),
      ],
      settings: () => settings,
    }),
    appendNoteOnce: async () => true,
    appendNote: async (to, note) => {
      notes.push({ ref: to, customType: note.customType, text: note.text });
    },
    appendQuestionRecord: async (to, write) => {
      recorded.push({ ref: to, write });
    },
    respond: async (of, response) => {
      responded.push({ ref: of, response });
    },
  };
  const owner = createWorkflowOwner(host);
  await owner.relayQuestions();
  await owner.relayQuestions();
  await owner.mirrorQuestions();
  await owner.mirrorQuestions();

  const to = (workspaceId: string, sessionId: string) =>
    delivered.filter(
      (entry) => entry.ref.workspaceId === workspaceId && entry.ref.sessionId === sessionId,
    );
  expect(to(E, "W")).toHaveLength(2);
  const forS1 = to(E, "W").find((entry) => entry.text.includes("s1"))!;
  for (const part of ["Implementer", "TASK-1.2", "Options: Allow once | Refuse"])
    expect(forS1.text).toContain(part);
  const forC1 = to(E, "W").find((entry) => entry.text.includes("c1"))!;
  expect(forC1.text).toContain("Answers: Confirm | Decline");
  expect(to(T, "T")).toHaveLength(1);
  expect(to(T, "T")[0]!.text).toContain("s2");
  expect(to(T, "T")[0]!.text).toContain("Reviewer");
  expect(delivered).toHaveLength(3);
  expect(delivered.some((entry) => ["i1", "s3", "m3"].some((id) => entry.text.includes(id)))).toBe(
    false,
  );
  for (const entry of delivered) {
    expect(entry.text).toContain(
      "Other questions is set to Lead decides for this thread, so you decide.",
    );
    expect(entry.text).toContain(
      "Only when the answer is the user's own to give, ask them first with ask_user and ask_reason, then pass on their answer with decided_by user.",
    );
  }

  expect(recorded.map((entry) => [entry.ref.sessionId, entry.write.requestId])).toEqual([
    ["U", "s3"],
    ["U", "m3"],
  ]);
  for (const entry of recorded) {
    expect(entry.write).toMatchObject({ from: "Reviewer" });
    expect(entry.write).not.toHaveProperty("subtask");
  }

  const W = { workspaceId: E, sessionId: "W" };
  const Tref = { workspaceId: T, sessionId: "T" };
  const Uref = { workspaceId: U, sessionId: "U" };
  expect((await owner.answerQuestion(W, "s2", "Allow once")).answered).toBe(false);
  expect((await owner.answerQuestion(Tref, "s1", "Allow once")).answered).toBe(false);
  expect((await owner.answerQuestion(Uref, "s3", "Allow once")).answered).toBe(false);
  expect((await owner.answerQuestion(W, "i1", "x")).answered).toBe(false);
  expect((await owner.answerQuestion(Uref, "m3", "Allow once")).answered).toBe(false);
  const own = { decidedBy: "workflow" as const, reason: "Needed.", cost: "None." };
  expect(
    (await owner.answerQuestion(W, "s1", "Allow once", { ...own, impact: " " })).answered,
  ).toBe(false);
  expect(responded).toEqual([]);

  const full = { ...own, impact: "It stages." };
  const first = await owner.answerQuestion(W, "s1", "Allow once", full);
  expect(first).toMatchObject({ answered: true, from: "Implementer", taskId: "TASK-1.2" });
  expect(responded[0]).toEqual({
    ref: { workspaceId: E, sessionId: "I" },
    response: { requestId: "s1", value: "Allow once" },
  });
  const entry = first.answered ? first.entry : undefined;
  expect(entry?.details).toMatchObject({
    type: "question",
    label: "Other questions",
    decidedBy: "workflow-lead",
    subtask: { taskId: "TASK-1.2" },
  });
  expect(entry?.content).toContain("Implementer");
  expect(notes).toMatchObject([
    { ref: { workspaceId: E, sessionId: "I" }, customType: "pi-gui.decision" },
  ]);

  const second = await owner.answerQuestion(Tref, "s2", "Allow once", full);
  expect(second).toMatchObject({ answered: true, from: "Reviewer" });
  const secondEntry = second.answered ? second.entry : undefined;
  expect(secondEntry?.details).toMatchObject({ type: "question", decidedBy: "lead" });
  expect(secondEntry?.details).not.toHaveProperty("subtask");

  const third = await owner.answerQuestion(W, "c1", "Confirm", full);
  expect(third.answered).toBe(true);
  expect(responded.at(-1)).toEqual({
    ref: { workspaceId: E, sessionId: "I" },
    response: { requestId: "c1", confirmed: true },
  });

  settings = withThreadDecision(settings, `${U}:U`, "merge", "lead");
  await owner.relayQuestions();
  await owner.relayQuestions();
  expect(delivered).toHaveLength(4);
  expect(to(U, "U")).toHaveLength(1);
  expect(to(U, "U")[0]!.text).toContain("m3");
  expect(to(U, "U")[0]!.text).toContain("Otherwise ask the user with ask_user first");
  const fourth = await owner.answerQuestion(Uref, "m3", "Allow once", full);
  const fourthEntry = fourth.answered ? fourth.entry : undefined;
  expect(fourthEntry?.details).toMatchObject({ type: "merge", label: "Merge", decidedBy: "lead" });
  expect(fourthEntry?.content).toContain("Reviewer");
});
