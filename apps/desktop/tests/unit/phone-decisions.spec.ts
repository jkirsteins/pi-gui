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
        label: "Questions",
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
    label: "Questions",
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
    "task_kind",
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
  ).toEqual(["ask", "ask", "ask", "ask", "ask", "ask", "ask", "ask", "ask"]);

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
