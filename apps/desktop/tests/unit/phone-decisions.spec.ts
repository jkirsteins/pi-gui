import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { createEmptyDesktopAppState, type WorkspaceRecord } from "../../contracts/desktop-state";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { PhoneView } from "../../electron/remote/phone-view";
import { projectTranscript } from "../../electron/remote/phone-projection";
import { fakeClock, fakeHost, session } from "./phone-fake-host";

const flush = () => new Promise((resolve) => setImmediate(resolve));
const at = "2026-09-21T12:00:00.000Z";
const row = (value: object) => value as unknown as TranscriptMessage;

test("decision entries go to a phone from version 13 and are left out for older phones", () => {
  const transcript = [
    row({ kind: "message", id: "u", role: "user", text: "Which store?", createdAt: at }),
    row({
      kind: "custom",
      id: "d1",
      createdAt: at,
      customType: "pi-gui.decision",
      text: "decision text",
      decision: {
        type: "question",
        label: "Other questions",
        decidedBy: "lead",
        what: 'Picked "Disk" on "Which store?"',
        why: "The spec names disk.",
        cost: "None.",
        impact: "Data survives a restart.",
      },
    }),
    row({
      kind: "custom",
      id: "d2",
      createdAt: at,
      customType: "pi-gui.decision",
      text: "decision text",
      decision: {
        type: "design",
        label: "Design and plan approval",
        decidedBy: "workflow-lead",
        subtask: { taskId: "TASK-1.2", title: "Second" },
        what: "Approved: Approve design: A",
        why: "It matches the epic.",
        cost: "None.",
        impact: "TASK-1.2 starts its build.",
      },
    }),
    row({ kind: "message", id: "a", role: "assistant", text: "Done.", createdAt: at }),
  ];

  const current = projectTranscript(transcript, "idle", new Set(), 13);
  expect(current.map((entry) => [entry.index, entry.kind])).toEqual([
    [0, "user"],
    [1, "decision"],
    [2, "decision"],
    [3, "assistant"],
  ]);
  expect(current[1]!.decision).toEqual({
    decision_type: "question",
    label: "Other questions",
    decided_by: "lead",
    what: 'Picked "Disk" on "Which store?"',
    why: "The spec names disk.",
    cost: "None.",
    impact: "Data survives a restart.",
  });
  expect(current[2]!.decision).toEqual({
    decision_type: "design",
    label: "Design and plan approval",
    decided_by: "workflow_lead",
    subtask: "TASK-1.2 Second",
    what: "Approved: Approve design: A",
    why: "It matches the epic.",
    cost: "None.",
    impact: "TASK-1.2 starts its build.",
  });

  const old = projectTranscript(transcript, "idle", new Set(), 12);
  expect(old.map((entry) => [entry.index, entry.kind, entry.text])).toEqual([
    [0, "user", "Which store?"],
    [1, "assistant", "Done."],
  ]);
});

const workspace = (id: string, extra: Partial<WorkspaceRecord>, sessions = [] as never[]) =>
  ({
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions,
    ...extra,
  }) as WorkspaceRecord;

test("a decision entry saved under the removed Subtask questions type still goes to the phone", () => {
  const transcript = [
    row({
      kind: "custom",
      id: "old",
      createdAt: at,
      customType: "pi-gui.decision",
      text: "decision text",
      decision: {
        type: "subtask_question",
        label: "Subtask questions",
        decidedBy: "workflow-lead",
        subtask: { taskId: "TASK-1.2", title: "Second" },
        what: 'Picked "Postgres" on "Which database?"',
        why: "The epic names Postgres.",
        cost: "None.",
        impact: "TASK-1.2 uses Postgres.",
      },
    }),
  ];

  const [entry] = projectTranscript(transcript, "idle", new Set(), 13);
  expect(entry?.kind).toBe("decision");
  expect(entry?.decision).toMatchObject({
    decision_type: "subtask_question",
    label: "Subtask questions",
    decided_by: "workflow_lead",
  });
});

test("the phone reads and sets decision settings through the desktop's paths", async () => {
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("P", {}),
      workspace("W", {
        kind: "worktree",
        rootWorkspaceId: "P",
        usesOpenSpec: true,
        sessions: [session("T", "Lead"), session("WK", "Worker")],
      }),
    ],
    workspaceOrder: ["P", "W"],
    childThreadLinks: [
      {
        id: "l1",
        parentWorkspaceId: "W",
        parentSessionId: "T",
        childWorkspaceId: "W",
        childSessionId: "WK",
        title: "Worker",
        status: "complete",
        role: "implementer",
      },
    ],
    leadDecisions: {
      defaultsByWorkspace: { P: { question: "lead" } },
      pinsBySession: { "W:T": { done: "lead" } },
    },
  } as never;
  const fake = fakeHost(state);
  const time = fakeClock();
  const view = new PhoneView(fake.host, time.clock);
  const results = () =>
    fake.sent
      .map((entry) => entry.message)
      .filter((message) => message.type === "command_result")
      .map((message) => message.content as { id: string; ok: boolean; error?: string });
  const command = (id: string, thread: string, action: object): Message =>
    ({
      type: "command",
      content: { id, thread, action },
    }) as unknown as Message;

  view.receive({ type: "thread_decisions_request", content: { thread: "W:T" } });
  view.receive({ type: "project_decisions_request", content: { project: "P" } });
  const answers = fake.sent.map((entry) => entry.message);
  const thread = answers.find((message) => message.type === "thread_decisions");
  const project = answers.find((message) => message.type === "project_decisions");
  if (thread?.type !== "thread_decisions" || project?.type !== "project_decisions")
    throw new Error("expected both answers");
  const order = [
    "question",
    "backlog",
    "understanding",
    "design",
    "amendment",
    "worker_model",
    "waive_checks",
    "merge",
    "done",
  ];
  expect(thread.content.thread).toBe("W:T");
  expect(thread.content.rows.map((entry) => entry.decision_type)).toEqual(order);
  const byType = (rows: typeof thread.content.rows, type: string) =>
    rows.find((entry) => entry.decision_type === type)!;
  expect(byType(thread.content.rows, "question")).toMatchObject({ value: "lead" });
  expect(byType(thread.content.rows, "question").pinned).toBeUndefined();
  expect(byType(thread.content.rows, "done")).toMatchObject({ value: "lead", pinned: true });
  expect(project.content.project).toBe("P");
  expect(project.content.rows.map((entry) => entry.decision_type)).toEqual(order);
  expect(byType(project.content.rows, "question").value).toBe("lead");
  expect(project.content.rows.filter((entry) => entry.pinned)).toEqual([]);
  expect(
    project.content.rows.filter((entry) => entry.decision_type !== "question").map((e) => e.value),
  ).toEqual(["ask", "ask", "ask", "ask", "ask", "ask", "ask", "ask"]);

  view.receive(
    command("c1", "W:T", {
      type: "set_decision",
      content: { decision_type: "design", value: "lead" },
    }),
  );
  view.receive(
    command("c2", "W:T", {
      type: "set_decision",
      content: { decision_type: "done", value: "default" },
    }),
  );
  view.receive({
    type: "project_command",
    content: {
      id: "c3",
      project: "P",
      action: { type: "set_decision_default", content: { decision_type: "merge", value: "lead" } },
    },
  } as unknown as Message);
  await flush();
  expect(fake.decisions.thread).toEqual([
    { ref: { workspaceId: "W", sessionId: "T" }, type: "design", pick: "lead" },
    { ref: { workspaceId: "W", sessionId: "T" }, type: "done", pick: "default" },
  ]);
  expect(fake.decisions.defaults).toEqual([{ workspaceId: "P", type: "merge", value: "lead" }]);
  expect(results()).toEqual([
    { id: "c1", ok: true },
    { id: "c2", ok: true },
    { id: "c3", ok: true },
  ]);

  view.receive(
    command("c4", "W:T", {
      type: "set_decision",
      content: { decision_type: "wizard", value: "lead" },
    }),
  );
  view.receive({
    type: "project_command",
    content: {
      id: "c5",
      project: "P",
      action: {
        type: "set_decision_default",
        content: { decision_type: "merge", value: "default" },
      },
    },
  } as unknown as Message);
  view.receive(
    command("c6", "W:WK", {
      type: "set_decision",
      content: { decision_type: "done", value: "lead" },
    }),
  );
  await flush();
  const refused = results().slice(3);
  expect(refused.map((entry) => [entry.id, entry.ok])).toEqual([
    ["c4", false],
    ["c5", false],
    ["c6", false],
  ]);
  for (const entry of refused) expect(entry.error).toBeTruthy();
  expect(fake.decisions.thread).toHaveLength(2);
  expect(fake.decisions.defaults).toHaveLength(1);
});

test("no phone gets a sub-thread cards row, and every phone gets the raising thread's label", async () => {
  const decisionRow = (id: string, type: string, label: string, decidedBy: string) =>
    row({
      kind: "custom",
      id,
      createdAt: at,
      customType: "pi-gui.decision",
      text: "decision text",
      decision: {
        type,
        label,
        decidedBy,
        what: `What ${id}`,
        why: "Why.",
        cost: "None.",
        impact: "Impact.",
      },
    });
  const dialog = {
    kind: "select",
    requestId: "r1",
    title: "May the reviewer stage an ignored file?",
    options: ["Allow once", "Refuse"],
    // The lead wrote this card for the user about its reviewer's card.
    aboutThread: ["W", "R"],
  };
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("P", {}),
      workspace("W", {
        kind: "worktree",
        rootWorkspaceId: "P",
        usesOpenSpec: true,
        sessions: [session("T", "Lead"), session("R", "Review")],
      }),
    ],
    workspaceOrder: ["P"],
    worktreesByWorkspace: {
      P: [
        {
          id: "w-record",
          rootWorkspaceId: "P",
          linkedWorkspaceId: "W",
          name: "W",
          path: "/tmp/W",
          status: "ready",
          branchName: "w",
          updatedAt: at,
        },
      ],
    },
    childThreadLinks: [
      {
        id: "l1",
        parentWorkspaceId: "W",
        parentSessionId: "T",
        childWorkspaceId: "W",
        childSessionId: "R",
        title: "Review",
        status: "running",
        role: "reviewer",
      },
    ],
    sessionExtensionUiBySession: {
      "W:T": { statuses: [], widgets: [], notices: [], pendingDialogs: [dialog] },
    },
  } as never;

  const run = async (version: number) => {
    const fake = fakeHost(state);
    fake.transcripts.set("W:T", [
      row({ kind: "message", id: "u", role: "user", text: "Review it", createdAt: at }),
      decisionRow("d1", "subtask_question", "Subtask questions", "workflow-lead"),
      decisionRow("d2", "subthread_card", "Sub-thread cards", "lead"),
      row({
        kind: "question",
        id: "question:r1",
        requestId: "r1",
        createdAt: at,
        question: { kind: "select", title: dialog.title, options: dialog.options },
        from: "Reviewer",
      }),
    ]);
    const time = fakeClock();
    const view = new PhoneView({ ...fake.host, phoneVersion: version }, time.clock);
    view.receive({ type: "thread_decisions_request", content: { thread: "W:T" } });
    view.receive({ type: "project_decisions_request", content: { project: "P" } });
    view.receive({
      type: "command",
      content: {
        id: "c1",
        thread: "W:T",
        action: {
          type: "set_decision",
          content: { decision_type: "subthread_card", value: "lead" },
        },
      },
    } as unknown as Message);
    view.receive({ type: "subscribe", content: { thread: "W:T" } });
    for (let step = 1; step <= 6; step += 1) {
      await flush();
      time.advanceTo(step * 500);
    }
    await flush();
    const messages = fake.sent.map((entry) => entry.message);
    const thread = messages.find((message) => message.type === "thread_decisions");
    const project = messages.find((message) => message.type === "project_decisions");
    const snapshot = messages
      .filter((message) => message.type === "state_snapshot" && message.content.transcript)
      .at(-1);
    if (
      thread?.type !== "thread_decisions" ||
      project?.type !== "project_decisions" ||
      snapshot?.type !== "state_snapshot"
    )
      throw new Error("expected the answers and a snapshot");
    const result = messages.find((message) => message.type === "command_result");
    view.dispose();
    return { thread, project, snapshot, result, fake };
  };

  const current = await run(15);
  const older = await run(14);
  for (const answers of [current, older]) {
    for (const rows of [answers.thread.content.rows, answers.project.content.rows]) {
      expect(rows).toHaveLength(9);
      expect(rows[0]).toMatchObject({
        decision_type: "question",
        label: "Other questions",
        value: "ask",
      });
      expect(rows.some((entry) => entry.decision_type === "subthread_card")).toBe(false);
    }
    expect(answers.fake.decisions.thread).toEqual([]);
    expect(answers.result).toMatchObject({
      type: "command_result",
      content: { id: "c1", ok: false },
    });
  }
  const entries = current.snapshot.content.transcript!.entries;
  expect(
    entries.filter((entry) => entry.kind === "decision").map((e) => e.decision?.decision_type),
  ).toEqual(["subtask_question", "subthread_card"]);
  expect(entries.find((entry) => entry.decision?.decision_type === "subthread_card")).toMatchObject(
    { decision: { label: "Sub-thread cards", decided_by: "lead" } },
  );
  const asked = entries.find((entry) => entry.kind === "question");
  expect(asked?.question?.from).toBe("Reviewer");
  expect(current.snapshot.content.cards).toHaveLength(1);
  expect(current.snapshot.content.cards[0]).toMatchObject({
    id: "r1",
    thread: "W:T",
    from: "Reviewer",
  });

  const olderEntries = older.snapshot.content.transcript!.entries;
  expect(
    olderEntries.filter((entry) => entry.kind === "decision").map((e) => e.decision?.decision_type),
  ).toEqual(["subtask_question"]);
  const plain = (list: typeof entries) =>
    list
      .filter((entry) => entry.decision?.decision_type !== "subthread_card")
      .map(({ kind, text, question, decision }) => ({ kind, text, question, decision }));
  expect(plain(olderEntries)).toEqual(plain(entries));
  expect(olderEntries.find((entry) => entry.kind === "question")?.question?.from).toBe("Reviewer");
  expect(older.snapshot.content.cards[0]).toMatchObject({ id: "r1", from: "Reviewer" });
});
