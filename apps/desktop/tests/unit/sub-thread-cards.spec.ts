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
import type { HostUiResponse, SessionRef } from "@pi-gui/session-driver";
import type { WorkflowRecord, WorkflowView } from "../../contracts/workflows";
import { cardDecisionType, cardRoute, threadCards } from "../../contracts/workflow-cards";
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

test("a sub-thread's choice or confirmation goes to its entry point's agent, and its text prompt shows there", () => {
  const state = buildState();
  expect(shown(state, TW, "T")).toEqual([
    ["t1", "T", undefined, undefined],
    ["r2", "R", "Reviewer", undefined],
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
  expect(shown(state, EW, "W")).toEqual([]);
  expect(entryOf(entries, "W")?.awaitingAnswer).not.toBe(true);
  expect(shown(state, EW, "L")).toEqual([]);
  expect(shown(state, EW, "I")).toEqual([]);
  expect(shown(state, EW, "IH")).toEqual([["ih1", "IH", undefined, undefined]]);

  const route = (workspaceId: string, sessionId: string, dialog: SessionExtensionDialogRecord) =>
    cardRoute(state, ref(workspaceId, sessionId), dialog);
  const second = { taskId: "TASK-1.2", title: "Second" };
  expect(route(TW, "T", confirm("t1"))).toBeUndefined();
  expect(route(PW, "PC", choose("p1"))).toBeUndefined();
  expect(route(TW, "R", choose("r1"))).toEqual({
    entry: ref(TW, "T"),
    toAgent: true,
    agentDecides: false,
    from: "Reviewer",
  });
  expect(route(TW, "R", text("r2"))).toMatchObject({ entry: ref(TW, "T"), toAgent: false });
  expect(route(TW, "H", choose("h1"))).toMatchObject({
    entry: ref(TW, "T"),
    toAgent: true,
    from: "Check the log",
  });
  expect(route(EW, "L", confirm("l1"))).toEqual({
    entry: ref(EW, "W"),
    toAgent: true,
    agentDecides: false,
    subtask: second,
  });
  expect(route(EW, "IH", choose("ih1"))).toEqual({
    entry: ref(EW, "W"),
    toAgent: true,
    agentDecides: false,
    subtask: second,
    from: "Read the docs",
  });
});

test("the entry point's row of a card's own type says who decides it, whatever thread raised it", () => {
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

  const state = buildState();
  const cards: [string, string, SessionExtensionDialogRecord][] = [
    [TW, "R", merge("rm")],
    [TW, "R", choose("rg")],
    [TW, "R", confirm("rc")],
    [EW, "L", merge("lm")],
    [EW, "L", choose("lg")],
    [EW, "L", confirm("lc")],
    [EW, "I", merge("im")],
    [EW, "I", choose("ig")],
  ];
  /** The cards the entry point's agent decides itself. Every card here goes to that agent. */
  const decided = (settings: DesktopAppState["leadDecisions"]) =>
    cards.flatMap(([workspaceId, sessionId, dialog]) => {
      const route = cardRoute(
        { ...state, leadDecisions: settings },
        ref(workspaceId, sessionId),
        dialog,
      );
      expect(route?.toAgent, dialog.requestId).toBe(true);
      return route?.agentDecides ? [dialog.requestId] : [];
    });
  const none = state.leadDecisions;
  const pin = withThreadDecision;

  expect(decided(none)).toEqual([]);
  expect(decided(pin(none, `${TW}:T`, "merge", "lead"))).toEqual(["rm"]);
  expect(decided(pin(none, `${TW}:T`, "question", "lead"))).toEqual(["rg", "rc"]);
  expect(decided(pin(none, `${TW}:R`, "question", "lead"))).toEqual([]);
  expect(decided(pin(none, `${EW}:W`, "merge", "lead"))).toEqual(["lm", "im"]);
  expect(decided(pin(none, `${EW}:W`, "question", "lead"))).toEqual(["lg", "lc", "ig"]);
  let leadOnly = pin(none, `${EW}:L`, "question", "lead");
  leadOnly = pin(leadOnly, `${EW}:L`, "merge", "lead");
  expect(decided(leadOnly)).toEqual([]);

  // A text prompt goes to no agent, whatever the settings.
  const prompt = cardRoute(
    { ...state, leadDecisions: pin(none, `${EW}:W`, "question", "lead") },
    ref(EW, "L"),
    text("li"),
  );
  expect(prompt).toMatchObject({ toAgent: false, agentDecides: false });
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
    respond: async (of, response) => {
      responded.push({ ref: of, response });
    },
  };
  const owner = createWorkflowOwner(host);
  await owner.relayQuestions();
  await owner.relayQuestions();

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
  expect(to(T, "T")[0]!.text).toContain("This card is shown by the Reviewer thread of this task.");
  for (const entry of [...to(E, "W"), ...to(T, "T")])
    expect(entry.text).toContain(
      "Other questions is set to Lead decides for this thread, so you decide. Answer it with answer_subtask_question, decided_by workflow, with a reason, a cost and an impact.",
    );
  expect(forS1.text).toContain(
    "This card is shown by the Implementer thread of subtask TASK-1.2 (Second) of the epic workflow for TASK-1.",
  );
  // U decides nothing itself: both of its reviewer's cards go to it for the user.
  expect(to(U, "U")).toHaveLength(2);
  const forS3 = to(U, "U").find((entry) => entry.text.includes("Question id: s3"))!;
  expect(forS3.text).toContain(
    "Other questions is set to Ask me for this thread, so the user decides and you do not. Put it to the user with put_subtask_question_to_user and this question id.",
  );
  const forM3 = to(U, "U").find((entry) => entry.text.includes("Question id: m3"))!;
  expect(forM3.text).toContain("Merge is set to Ask me for this thread");
  expect(delivered).toHaveLength(5);
  expect(delivered.some((entry) => entry.text.includes("i1"))).toBe(false);

  const W = { workspaceId: E, sessionId: "W" };
  const Tref = { workspaceId: T, sessionId: "T" };
  const Uref = { workspaceId: U, sessionId: "U" };
  expect((await owner.answerQuestion(W, "s2", "Allow once")).answered).toBe(false);
  expect((await owner.answerQuestion(Tref, "s1", "Allow once")).answered).toBe(false);
  expect((await owner.answerQuestion(W, "i1", "x")).answered).toBe(false);
  const own = { decidedBy: "workflow" as const, reason: "Needed.", cost: "None." };
  for (const id of ["s3", "m3"])
    expect(
      await owner.answerQuestion(Uref, id, "Allow once", { ...own, impact: "It stages." }),
    ).toMatchObject({ answered: false, reason: expect.stringContaining("is set to Ask me") });
  expect(
    (await owner.answerQuestion(W, "s1", "Allow once", { ...own, impact: " " })).answered,
  ).toBe(false);
  expect(responded).toEqual([]);

  const full = { ...own, impact: "It stages." };
  const first = await owner.answerQuestion(W, "s1", "Allow once", full);
  expect(first).toMatchObject({ answered: true, from: "Implementer", taskId: "TASK-1.2" });
  expect(responded[0]).toEqual({
    ref: { workspaceId: E, sessionId: "I" },
    response: { requestId: "s1", value: "Allow once", byAgent: true },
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

  // The task lead puts its reviewer's card to the user, and the pick goes to the reviewer.
  const put = owner.putQuestion(Uref, {
    questionId: "s3",
    question: "May the reviewer stage a file that git ignores?",
    context: "The review log is ignored by git. The reviewer wants to commit it.",
    options: [
      { label: "Allow it once (recommended)", answer: "Allow once" },
      { label: "Refuse", answer: "Refuse" },
    ],
  });
  expect(put).toMatchObject({
    put: true,
    where: "the Reviewer thread of this task",
    from: "Reviewer",
    title: expect.stringContaining(
      'Asked for the Reviewer thread of this task. Its own question: "Allow a forced git command?"',
    ),
  });
  if (!put.put) throw new Error(put.reason);
  expect(put.passOn).toEqual({ card: "s3", answers: ["Allow once", "Refuse"] });
  await owner.settleUserCard(
    Uref,
    { requestId: "own-s3", options: [...put.labels], passOn: put.passOn },
    "Allow it once (recommended)",
  );
  expect(responded.at(-1)).toEqual({
    ref: { workspaceId: U, sessionId: "RU" },
    response: { requestId: "s3", value: "Allow once" },
  });
  expect(notes.slice(-2)).toMatchObject([
    {
      ref: { workspaceId: U, sessionId: "RU" },
      customType: "workflow-answer",
      text: "Decided by the user, passed on by the task lead: Allow once",
    },
    {
      ref: Uref,
      customType: "workflow-answer",
      text: expect.stringContaining("Answered a card from the Reviewer thread: Allow a forced"),
    },
  ]);

  settings = withThreadDecision(settings, `${U}:U`, "merge", "lead");
  const fourth = await owner.answerQuestion(Uref, "m3", "Allow once", full);
  const fourthEntry = fourth.answered ? fourth.entry : undefined;
  expect(fourthEntry?.details).toMatchObject({ type: "merge", label: "Merge", decidedBy: "lead" });
  expect(fourthEntry?.content).toContain("Reviewer");
});
