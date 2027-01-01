import { mergeQueueViews } from "../../contracts/merge-queue";
import { expect, test } from "@playwright/test";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import { STARTED_BY_FLAG } from "../../contracts/extension-flags";
import { workspaceIconUrl } from "../../contracts/workspace-icon";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type SessionExtensionDialogRecord,
  type SessionRecord,
  type WorkspaceRecord,
  type WorktreeRecord,
} from "../../contracts/desktop-state";
import {
  buildThreadSidebarModel,
  threadIndicator,
  type ThreadListEntry,
} from "../../contracts/thread-groups";
import type { WorkflowView } from "../../contracts/workflows";
import type { ScheduledTaskRecord } from "../../contracts/scheduled-tasks";
import { PhoneView } from "../../electron/remote/phone-view";
import type {
  Message,
  Project,
  ThreadSummary,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  MAX_PLAINTEXT_BYTES,
  PROJECT_BUDGET_BYTES,
  messageBytes,
  snapshotMessages,
  projectCards,
  projectThreads,
  projectTranscript,
  projectWorkflow,
  projectQuestionSections,
} from "../../electron/remote/phone-projection";
import { openQuestionIds } from "../../electron/remote/phone-questions";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { fakeClock, fakeHost, session as fakeSession, stateOf } from "./phone-fake-host";

const iso = (hoursAgo: number) => new Date(Date.UTC(2026, 8, 21, 12 - hoursAgo)).toISOString();

function session(
  id: string,
  title: string,
  hoursAgo: number,
  extra: Partial<SessionRecord> = {},
): SessionRecord {
  return {
    id,
    title,
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
    updatedAt: iso(hoursAgo),
    ...extra,
  };
}

function workspace(
  id: string,
  name: string,
  sessions: readonly SessionRecord[],
  extra: Partial<WorkspaceRecord> = {},
): WorkspaceRecord {
  return {
    id,
    name,
    path: `/tmp/${name}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions,
    ...extra,
  };
}

const dialogs = (...pendingDialogs: SessionExtensionDialogRecord[]) => ({
  statuses: [],
  widgets: [],
  notices: [],
  pendingDialogs,
});
const select = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "select",
  requestId,
  title: "Which database?",
  options: ["Postgres", "SQLite"],
  askUser: true,
});
const confirm = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "confirm",
  requestId,
  title: "Approve design: A",
  message: "Design A is ready.",
});
/** A text prompt. Unlike a choice or a confirmation, it shows to the user at its entry point. */
const prompt = (requestId: string): SessionExtensionDialogRecord => ({
  kind: "input",
  requestId,
  title: "Name it",
});

function rowOf(entries: readonly ThreadListEntry[], key: string): ThreadListEntry | undefined {
  for (const entry of entries) {
    if (`${entry.workspaceId}:${entry.session.id}` === key) return entry;
    const nested = rowOf(entry.children ?? [], key);
    if (nested) return nested;
  }
  return undefined;
}

function fixtureState(): DesktopAppState {
  const p1 = workspace(
    "p1",
    "P1",
    [
      session("review", "[Review] TASK-360.5: Remote API", 1),
      session("plain", "Plain", 2),
      session("running", "Running one", 3, { status: "running" }),
      session("failed", "Failed one", 4, { status: "failed" }),
      session("archived", "Archived one", 5, { archivedAt: iso(0) }),
      session("asking", "Asking", 6),
      session("parent", "Parent", 7),
      session("done", "[Done] TASK-9: Old", 8),
      session("wf", "Workflow", 9),
      session("lead", "Lead", 10),
    ],
    { usesOpenSpec: true, iconUrl: workspaceIconUrl("p1", "aaa-bbb") },
  );
  const p2 = workspace("p2", "P2", [session("p2-thread", "P2 thread", 11)]);
  const p3 = workspace("p3", "P3", [session("p3-old", "P3 old", 12, { archivedAt: iso(0) })], {
    isGitRepository: false,
  });
  const wt = workspace("wt", "feature", [session("wt-thread", "Worktree thread", 0.5)], {
    kind: "worktree",
    rootWorkspaceId: "p1",
    branchName: "feature",
  });
  const worktree: WorktreeRecord = {
    id: "wt-record",
    rootWorkspaceId: "p1",
    linkedWorkspaceId: "wt",
    name: "feature",
    path: "/tmp/feature",
    status: "ready",
    branchName: "feature",
    updatedAt: iso(0),
  };
  const childLink: ChildThreadLink = {
    id: "link",
    parentWorkspaceId: "p1",
    parentSessionId: "parent",
    childWorkspaceId: "p1",
    childSessionId: "child",
    title: "child",
    status: "complete",
  };
  p1.sessions = [...p1.sessions, session("child", "Child", 13)];
  const workflow: WorkflowView = {
    id: "w",
    workspaceId: "p1",
    sessionId: "wf",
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
        lead: { workspaceId: "p1", sessionId: "lead" },
      },
    ],
  };
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [p1, p2, p3, wt],
    workspaceOrder: ["p2", "p1", "p3"],
    runtimeByWorkspace: {
      p1: {
        extensions: [
          {
            path: "/lifecycle.ts",
            displayName: "lifecycle",
            enabled: true,
            flags: [STARTED_BY_FLAG],
            flagDetails: [{ name: STARTED_BY_FLAG, type: "string" }],
          },
        ],
      } as unknown as RuntimeSnapshot,
    },
    worktreesByWorkspace: { p1: [worktree] },
    childThreadLinks: [childLink],
    workflows: [workflow],
    sessionExtensionUiBySession: {
      "p1:asking": dialogs(select("a1")),
      "p1:child": dialogs(select("c1")),
      "p1:done": dialogs(select("d1")),
      "p1:lead": dialogs(confirm("l1"), prompt("l2")),
    },
  } as DesktopAppState;
}

test("a project offers Lifecycle before the desktop has loaded its runtime", () => {
  const { projects } = projectThreads({ ...fixtureState(), runtimeByWorkspace: {} });
  expect(projects.map((project) => [project.id, project.offers_process === true])).toEqual([
    ["p2", false],
    ["p1", true],
    ["p3", false],
  ]);
});

test("the projection lists projects and threads with the mvp fields", () => {
  const state = fixtureState();
  const { projects, threads } = projectThreads(state);

  expect(projects).toEqual([
    { id: "p2", name: "P2", offers_worktree: true, offers_run: true },
    {
      id: "p1",
      name: "P1",
      offers_worktree: true,
      offers_process: true,
      icon: "aaa-bbb",
      offers_run: true,
    },
    { id: "p3", name: "P3", offers_run: true },
  ]);
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  expect(byId.get("wt:wt-thread")?.project_id).toBe("p1");
  expect(byId.has("p1:archived")).toBe(false);
  expect(byId.has("p3:p3-old")).toBe(false);

  const model = buildThreadSidebarModel(state);
  expect(threads.map((thread) => thread.id)).toEqual(
    model.recencyOrder.map((entry) => `${entry.workspaceId}:${entry.session.id}`),
  );
  expect(byId.get("p1:review")).toEqual({
    id: "p1:review",
    project_id: "p1",
    title: "Remote API",
    status: "idle",
    stage: "review",
    backlog_task: "TASK-360.5",
    needs_you: false,
  });
  expect(byId.get("p1:plain")).toMatchObject({ title: "Plain", status: "idle" });
  expect(byId.get("p1:plain")).not.toHaveProperty("stage");
  expect(byId.get("p1:plain")).not.toHaveProperty("backlog_task");
  expect(byId.get("p1:running")?.status).toBe("running");
  expect(byId.get("p1:failed")?.status).toBe("failed");
  expect(byId.get("p1:done")).toMatchObject({
    title: "Old",
    stage: "done",
    backlog_task: "TASK-9",
  });

  const many = {
    ...createEmptyDesktopAppState(),
    workspaces: Array.from({ length: 400 }, (_, index) =>
      workspace(`w${index}`, "\u{1F600}".repeat(120), [
        session(`s${index}`, `Thread ${index}`, index / 100),
      ]),
    ),
    workspaceOrder: Array.from({ length: 400 }, (_, index) => `w${index}`),
  } as DesktopAppState;
  const crowded = projectThreads(many);
  expect(Buffer.byteLength(JSON.stringify(crowded.projects), "utf8")).toBeLessThanOrEqual(
    PROJECT_BUDGET_BYTES,
  );
  expect(crowded.projects.length).toBeGreaterThan(0);
  expect(crowded.projects.length).toBeLessThan(400);
  expect(crowded.projects.map((project) => project.id)).toEqual(
    buildThreadSidebarModel(many)
      .folders.slice(0, crowded.projects.length)
      .map((folder) => folder.id),
  );
  expect(crowded.threads).toHaveLength(400);
  for (const message of snapshotMessages(1, { ...crowded, cards: [], queue: [], limits: [] })) {
    expect(messageBytes(message)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
  }

  const allRows = model.workspaceGroups.flatMap((group) => group.threads);
  for (const thread of threads) {
    const row = rowOf(allRows, thread.id) ?? rowOf(model.recencyOrder, thread.id);
    expect(row, thread.id).toBeDefined();
    expect(thread.needs_you, thread.id).toBe(threadIndicator(row!) === "waiting");
  }
  expect(byId.get("p1:asking")?.needs_you).toBe(true);
  expect(byId.get("p1:parent")?.needs_you).toBe(true);
  expect(byId.get("p1:wf")?.needs_you).toBe(true);
  expect(byId.get("p1:done")?.needs_you).toBe(false);
  expect(byId.get("p1:lead")?.needs_you).toBe(false);
});

test("a lead with a merged pull request is projected as merged", () => {
  const pr = (number: number, state: "open" | "merged") => ({
    url: `https://github.com/acme/widgets/pull/${number}`,
    repository: "acme/widgets",
    number,
    state,
  });
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("p1", "P1", [
        session("land", "[Merge] Land it", 1, { pullRequests: [pr(7, "merged")] }),
        session("keep", "[Merge] Keep it", 2, { pullRequests: [pr(8, "open")] }),
      ]),
    ],
    workspaceOrder: ["p1"],
  } as DesktopAppState;
  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  expect(byId.get("p1:land")).toMatchObject({ stage: "merged", title: "Land it" });
  expect(byId.get("p1:keep")).toMatchObject({ stage: "merge" });
});

test("a lead in the merge queue is projected with the stage queued", () => {
  const record = {
    id: "q",
    workspaceId: "p1",
    sessionId: "queued",
    path: "/tmp/p1",
    repository: "acme/widgets",
    base: "jk",
    pr: 7,
    url: "https://github.com/acme/widgets/pull/7",
    joinedAt: "2026-12-26T09:00:00.000Z",
    step: "waiting" as const,
    stepSince: "2026-12-26T09:00:00.000Z",
  };
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("p1", "P1", [
        session("queued", "[Ready] Queue it", 1),
        session("ready", "[Ready] Wait for me", 2),
      ]),
    ],
    workspaceOrder: ["p1"],
    mergeQueue: mergeQueueViews([record], [], () => "[Ready] Queue it"),
  } as DesktopAppState;
  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  expect(byId.get("p1:queued")).toMatchObject({ stage: "queued", title: "Queue it" });
  expect(byId.get("p1:ready")).toMatchObject({ stage: "ready" });
});

test("a thread summary carries the session's model and thinking level", () => {
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("p1", "P1", [
        session("both", "Both", 1, {
          config: { provider: "claude-bridge", modelId: "claude-opus-5-5", thinkingLevel: "high" },
        }),
        session("model-only", "Model only", 2, {
          config: { provider: "openai", modelId: "gpt-5" },
        }),
        session("no-model", "No model", 3, { config: { thinkingLevel: "low" } }),
        session("none", "None", 4),
      ]),
    ],
    workspaceOrder: ["p1"],
  } as DesktopAppState;
  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  expect(byId.get("p1:both")).toMatchObject({
    model: "claude-bridge:claude-opus-5-5",
    thinking_level: "high",
  });
  expect(byId.get("p1:model-only")).toMatchObject({ model: "openai:gpt-5" });
  expect(byId.get("p1:model-only")).not.toHaveProperty("thinking_level");
  expect(byId.get("p1:no-model")).toMatchObject({ thinking_level: "low" });
  expect(byId.get("p1:no-model")).not.toHaveProperty("model");
  expect(byId.get("p1:none")).not.toHaveProperty("model");
  expect(byId.get("p1:none")).not.toHaveProperty("thinking_level");
});

const item = (kind: string, extra: Record<string, unknown> = {}) =>
  ({
    kind,
    id: `${kind}-${Math.random()}`,
    createdAt: "2026-09-21T12:00:00.000Z",
    ...extra,
  }) as unknown as TranscriptMessage;
const message = (role: string, text: string, extra: Record<string, unknown> = {}) =>
  item("message", { role, text, ...extra });
const tool = (label: string, status: string) =>
  item("tool", { callId: "c", toolName: "read", label, status });

test("transcript entries carry the message id from version 16", () => {
  const id = `m-${"a".repeat(32)}`;
  const transcript = [
    message("user", "one", { messageId: id }),
    message("user", "two"),
    message("assistant", "three"),
  ];
  const project = (version: number) => projectTranscript(transcript, "idle", new Set(), version);
  const [first, ...rest] = project(16);
  expect(first?.message_id).toBe(id);
  for (const entry of rest) expect(entry).not.toHaveProperty("message_id");
  const older = project(15);
  for (const entry of older) expect(entry).not.toHaveProperty("message_id");
  const { message_id: _, ...plain } = first!;
  expect(older).toEqual([plain, ...rest]);
});

test("a thread's transcript is projected, streams and pages newest first", async () => {
  const mixed = [
    message("user", "hi", { attachments: [{ kind: "image", name: "a.png" }] }),
    message("assistant", "hello"),
    tool("Read package.json", "success"),
    item("custom", { text: "from another thread" }),
    item("card"),
    item("question"),
    item("pin"),
    item("shell"),
    item("activity", { label: "x" }),
    item("summary", { label: "x", presentation: "inline" }),
    item("mcp-card"),
    message("compactionSummary", "compacted"),
    message("assistant", "working"),
  ];
  const running = projectTranscript(mixed, "running");
  expect(running.map((entry) => [entry.index, entry.kind, entry.text, entry.streaming])).toEqual([
    [0, "user", "hi", false],
    [1, "assistant", "hello", false],
    [2, "tool", "Read package.json", false],
    [3, "assistant", "working", true],
  ]);
  expect(projectTranscript(mixed, "idle").some((entry) => entry.streaming)).toBe(false);
  const withRunningTool = projectTranscript(
    [message("user", "go"), tool("Bash ls", "running")],
    "idle",
  );
  expect(withRunningTool.map((entry) => entry.streaming)).toEqual([false, true]);
  expect(projectTranscript([tool("", "success")], "idle")[0]?.text).toBe("read");

  const time = fakeClock();
  const fake = fakeHost(stateOf([fakeSession("long", "Long")]), time.at);
  fake.transcripts.set(
    "ws:long",
    Array.from({ length: 130 }, (_, index) =>
      message(index % 2 ? "assistant" : "user", `m${index}`),
    ),
  );
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:long" } });
  {
    await new Promise((resolve) => setImmediate(resolve));
    const snapshot = fake.sent[0]!.message;
    if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
    expect(snapshot.content.transcript?.thread).toBe("ws:long");
    expect(snapshot.content.transcript?.start).toBe(80);
    expect(snapshot.content.transcript?.entries.map((entry) => entry.index)).toEqual(
      Array.from({ length: 50 }, (_, index) => 80 + index),
    );
    const page = (thread: string, before: number) => {
      const before_ = fake.sent.length;
      view.receive({ type: "page_request", content: { thread, before } });
      return fake.sent.slice(before_).map((entry) => entry.message);
    };
    const first = page("ws:long", 80)[0];
    if (first?.type !== "transcript_page") throw new Error("expected a page");
    expect(first.content.start).toBe(30);
    expect(first.content.entries.map((entry) => entry.index)).toEqual(
      Array.from({ length: 50 }, (_, index) => 30 + index),
    );
    const second = page("ws:long", 30)[0];
    if (second?.type !== "transcript_page") throw new Error("expected a page");
    expect(second.content.start).toBe(0);
    expect(second.content.entries).toHaveLength(30);
    expect(page("ws:long", 0)).toEqual([]);
    expect(page("ws:other", 80)).toEqual([]);
    view.dispose();
  }
});

test("every message fits the plaintext limit", async () => {
  const limit = 65519;
  const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
  const emoji = "\u{1F600}".repeat(200);
  const sessions = Array.from({ length: 150 }, (_, index) =>
    fakeSession(`t${index}`, emoji, {
      updatedAt: new Date(Date.UTC(2026, 8, 21, 12, 0, 150 - index)).toISOString(),
    }),
  );
  const time = fakeClock();
  const fake = fakeHost(stateOf(sessions), time.at);
  const source = "€".repeat(6667);
  const entriesOf = (prefix: string) =>
    Array.from({ length: 60 }, (_, index) =>
      message(index % 2 ? "assistant" : "user", `${prefix}${index} ${source}`),
    );
  fake.transcripts.set("ws:t0", entriesOf("old"));
  const view = new PhoneView(fake.host, time.clock);
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  view.receive({ type: "subscribe", content: { thread: "ws:t0" } });
  await flush();
  const snapshot = fake.sent[0]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  const { projects, threads, transcript } = snapshot.content;
  expect(bytes({ projects, threads })).toBeLessThanOrEqual(32768);
  for (const thread of threads) expect(Array.from(thread.title)).toHaveLength(120);

  const expectTrimmed = (text: string, original: string) => {
    expect(text.endsWith(" [trimmed]")).toBe(true);
    const kept = text.slice(0, -" [trimmed]".length);
    expect(original.startsWith(kept)).toBe(true);
    expect(Buffer.byteLength(kept, "utf8")).toBeLessThanOrEqual(8192);
    expect(Buffer.byteLength(kept, "utf8") + 3).toBeGreaterThan(8192);
  };
  expect(transcript?.entries.length).toBeGreaterThan(0);
  for (const entry of transcript!.entries) {
    expectTrimmed(entry.text, `old${entry.index} ${source}`);
  }

  time.advanceTo(100);
  fake.transcripts.set("ws:t0", entriesOf("new"));
  fake.setState(stateOf(sessions, { revision: 2 }));
  await flush();
  const replaced = fake.sent
    .map((sent) => sent.message)
    .find((candidate) => "seq" in candidate.content && candidate.content.seq === 2)!;
  expect(replaced.type).toBe("state_snapshot");
  if (replaced.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(replaced.content.seq).toBe(2);

  let start = replaced.content.transcript!.start;
  while (start > 0) {
    const before = fake.sent.length;
    view.receive({ type: "page_request", content: { thread: "ws:t0", before: start } });
    const page = fake.sent[before]!.message;
    if (page.type !== "transcript_page") throw new Error("expected a page");
    expect(page.content.start).toBeLessThan(start);
    expectTrimmed(page.content.entries[0]!.text, `new${page.content.start} ${source}`);
    start = page.content.start;
  }
  expect(start).toBe(0);
  for (const sent of fake.sent) expect(bytes(sent.message)).toBeLessThanOrEqual(limit);
  view.dispose();

  const short = Array.from({ length: 150 }, (_, index) =>
    fakeSession(`t${index}`, `T${index}`, {
      updatedAt: new Date(Date.UTC(2026, 8, 21, 12, 0, 150 - index)).toISOString(),
    }),
  );
  const shortTime = fakeClock();
  const shortFake = fakeHost(stateOf(short), shortTime.at);
  const shortView = new PhoneView(shortFake.host, shortTime.clock);
  shortView.receive({ type: "subscribe", content: {} });
  const capped = shortFake.sent[0]!.message;
  if (capped.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(phoneAfter(shortFake.sent).threads.map((thread) => thread.id)).toEqual(
    Array.from({ length: 150 }, (_, index) => `ws:t${index}`),
  );
  expect(capped.content.threads.map((thread) => thread.id)).toEqual(
    Array.from({ length: 150 }, (_, index) => `ws:t${index}`),
  );
  shortView.dispose();

  const long600 = "\u{1F600}".repeat(600);
  const cut = (text: string, chars: number) => Array.from(text).slice(0, chars).join("");
  const bigState = stateOf([fakeSession("w", "W"), fakeSession("l", "L")], {
    workflows: [
      {
        id: "wf",
        workspaceId: "ws",
        sessionId: "w",
        parentTask: "TASK-1",
        parentTitle: "Epic",
        concurrency: 3,
        nodes: [
          {
            taskId: "TASK-9",
            title: long600,
            ordinal: 0,
            waitsOn: [],
            status: "running",
            lead: { workspaceId: "ws", sessionId: "l" },
          },
        ],
      },
    ] as WorkflowView[],
    // The workflow thread's own card about its lead's card, as put_subtask_question_to_user opens it.
    sessionExtensionUiBySession: {
      "ws:w": dialogs({
        kind: "select",
        requestId: "big",
        title: `${long600}\nlater lines`,
        options: Array.from({ length: 100 }, (_, index) => `${index}${long600}`),
        aboutThread: ["ws", "l"],
      }),
    },
  });
  const bigTime = fakeClock();
  const bigFake = fakeHost(bigState, bigTime.at);
  bigFake.transcripts.set(
    "ws:w",
    Array.from({ length: 60 }, (_, index) => {
      const requestId = `r${index}`;
      return item("question", {
        id: `question:${requestId}`,
        requestId,
        question: {
          kind: "confirm",
          title: long600,
          message: "m",
          tabs: Array.from({ length: 10 }, (__, tab) => ({
            label: `${tab}${long600}`,
            markdown: "x",
          })),
        },
        subtask: { taskId: "TASK-9", title: long600 },
        outcome: { type: "picked", option: long600 },
      });
    }),
  );
  const bigView = new PhoneView(bigFake.host, bigTime.clock);
  bigView.receive({ type: "subscribe", content: { thread: "ws:w" } });
  await flush();
  const big = bigFake.sent[0]!.message;
  if (big.type !== "state_snapshot") throw new Error("expected a snapshot");
  const [card] = big.content.cards ?? [];
  expect(Array.from(card!.heading)).toHaveLength(500);
  expect(card!.options.length).toBeGreaterThan(0);
  expect(card!.options.length).toBeLessThan(100);
  expect(card!.options).toEqual(card!.options.map((_, index) => cut(`${index}${long600}`, 200)));
  expect(bytes(card)).toBeLessThanOrEqual(16384);
  const questions = big.content.transcript!.entries.flatMap((entry) =>
    entry.question ? [entry.question] : [],
  );
  expect(questions.length).toBeGreaterThan(0);
  for (const question of questions) {
    expect(Array.from(question.outcome!)).toHaveLength(200);
    expect(Array.from(question.subtask!)).toHaveLength(200);
    expect(question.sections).toHaveLength(10);
    for (const label of question.sections ?? []) expect(Array.from(label)).toHaveLength(200);
  }
  for (const sent of bigFake.sent) expect(bytes(sent.message)).toBeLessThanOrEqual(limit);
  bigView.dispose();
});

const record = (
  requestId: string,
  question: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => item("question", { id: `question:${requestId}`, requestId, question, ...extra });

test("the open thread's card and question records are projected as the window draws them", () => {
  const sessions = ["s", "c", "a", "w", "l", "m", "q"].map((id) =>
    fakeSession(id, id.toUpperCase()),
  );
  const choice = (requestId: string, title: string, extra: Record<string, unknown> = {}) =>
    ({
      kind: "select",
      requestId,
      title,
      options: ["Postgres", "SQLite"],
      ...extra,
    }) as SessionExtensionDialogRecord;
  const tabs = [
    { label: "Proposal", markdown: "Why we do it" },
    { label: "Design", markdown: "How we do it" },
  ];
  const state = stateOf(sessions, {
    workflows: [
      {
        id: "wf",
        workspaceId: "ws",
        sessionId: "w",
        parentTask: "TASK-1",
        parentTitle: "Epic",
        concurrency: 3,
        nodes: [
          {
            taskId: "TASK-9",
            title: "Lead task",
            ordinal: 0,
            waitsOn: [],
            status: "running",
            lead: { workspaceId: "ws", sessionId: "l" },
          },
        ],
      },
    ] as WorkflowView[],
    sessionExtensionUiBySession: {
      "ws:s": dialogs(choice("s1", "Which database?\nWe need **one**.", { askUser: true })),
      "ws:c": dialogs({
        kind: "confirm",
        requestId: "c1",
        title: "Set up a backlog?",
        message: "This adds a folder.",
      }),
      "ws:a": dialogs({
        kind: "confirm",
        requestId: "a1",
        title: "Approve design: A",
        message: "Design A is ready.",
        tabs,
      }),
      "ws:l": dialogs(choice("hidden", "The lead's own card")),
      "ws:w": dialogs(choice("l1", "Lead question", { aboutThread: ["ws", "l"] })),
      "ws:m": dialogs(
        { kind: "input", requestId: "m1", title: "Name?" },
        { kind: "editor", requestId: "m2", title: "Edit" },
      ),
      "ws:q": dialogs(choice("q1", "Older"), choice("q2", "Newer")),
    },
  });
  const ref = (sessionId: string) => ({ workspaceId: "ws", sessionId });
  const entriesOf = (sessionId: string, transcript: TranscriptMessage[]) =>
    projectTranscript(transcript, "idle", openQuestionIds(state, ref(sessionId)));
  const select_ = {
    kind: "select",
    title: "Which database?\nWe need **one**.",
    options: ["Postgres", "SQLite"],
  };

  expect(projectCards(state, ref("s"))).toEqual([
    {
      id: "s1",
      thread: "ws:s",
      heading: "Which database?",
      options: ["Postgres", "SQLite"],
      close: "dismiss",
    },
  ]);
  const sTranscript = [
    record(
      "old",
      { kind: "select", title: "Color?", options: ["Red", "Blue"] },
      { outcome: { type: "picked", option: "Red" } },
    ),
    record(
      "gone",
      { kind: "select", title: "Skipped?", options: ["Yes"] },
      { outcome: { type: "closed" } },
    ),
    record("s1", select_),
    record("stale", { kind: "select", title: "Stale?", options: ["Yes"] }),
  ];
  const sEntries = entriesOf("s", sTranscript);
  expect(sEntries.map((entry) => [entry.kind, entry.text, entry.question])).toEqual([
    ["question", "Color?", { id: "old", outcome: "Red", sections: [] }],
    ["question", "Skipped?", { id: "gone", outcome: "Not answered", sections: [] }],
    ["question", "Which database?", { id: "s1", sections: [""] }],
  ]);
  expect(projectQuestionSections(sTranscript, openQuestionIds(state, ref("s"))).get("s1")).toEqual([
    { label: "", markdown: "We need **one**." },
  ]);

  const cCard = projectCards(state, ref("c"))[0]!;
  expect(cCard).toMatchObject({
    options: ["Confirm"],
    close: "cancel",
    heading: "Set up a backlog?",
  });
  const cTranscript = [
    record("c1", { kind: "confirm", title: "Set up a backlog?", message: "This adds a folder." }),
  ];
  expect(entriesOf("c", cTranscript)[0]?.question?.sections).toEqual([""]);
  expect(projectQuestionSections(cTranscript, openQuestionIds(state, ref("c"))).get("c1")).toEqual([
    { label: "", markdown: "This adds a folder." },
  ]);

  const aTranscript = [
    record("a1", {
      kind: "confirm",
      title: "Approve design: A",
      message: "Design A is ready.",
      tabs,
    }),
  ];
  expect(entriesOf("a", aTranscript)[0]?.question?.sections).toEqual(["Proposal", "Design"]);

  expect(projectCards(state, ref("w"))).toEqual([
    {
      id: "l1",
      thread: "ws:w",
      subtask: "TASK-9 Lead task",
      heading: "Lead question",
      options: ["Postgres", "SQLite"],
      close: "dismiss",
    },
  ]);
  const wTranscript = [
    record(
      "l1",
      { kind: "select", title: "Lead question", options: ["Postgres", "SQLite"] },
      {
        subtask: { taskId: "TASK-9", title: "Lead task" },
      },
    ),
  ];
  expect(entriesOf("w", wTranscript)[0]?.question).toEqual({
    id: "l1",
    subtask: "TASK-9 Lead task",
    sections: [],
  });

  expect(projectCards(state, ref("l"))).toEqual([]);
  expect(
    entriesOf("l", [
      record("l1", { kind: "select", title: "Lead question", options: ["Postgres"] }),
    ]),
  ).toEqual([]);
  expect(projectCards(state, ref("m"))).toEqual([]);
  expect(entriesOf("m", [item("question")])).toEqual([]);

  expect(projectCards(state, ref("q"))).toMatchObject([{ id: "q1", heading: "Older" }]);
  const qEntries = entriesOf("q", [
    record("q1", { kind: "select", title: "Older", options: ["Postgres"] }),
    record("q2", { kind: "select", title: "Newer", options: ["Postgres"] }),
  ]);
  expect(qEntries.map((entry) => entry.question?.outcome)).toEqual([undefined, undefined]);
  expect(qEntries).toHaveLength(2);
});

test("entries carry attachment names, the tool call and the worked time", async () => {
  const at = (time: string) => ({ createdAt: `2026-09-21T${time}.000Z` });
  const toolRow = (label: string, toolName: string, status: string, time: string) =>
    item("tool", { callId: label, toolName, label, status, ...at(time) });
  const transcript = (secondStatus: string) => [
    message("user", "look", {
      ...at("10:00:00"),
      attachments: [
        { kind: "image", name: "a.png", mimeType: "image/png", data: "AAEC" },
        { kind: "image", mimeType: "image/png", data: "AAEC" },
        { kind: "file", name: "n.txt", mimeType: "text/plain", fsPath: "/tmp/n.txt" },
      ],
    }),
    toolRow("Read a.ts", "read", "success", "10:00:20"),
    toolRow("Ran tests", "bash", secondStatus, "10:00:40"),
    message("assistant", "Done", at("10:02:05")),
    message("user", "next", at("10:03:00")),
    message("assistant", "ok", at("10:03:10")),
  ];
  const idle = projectTranscript(transcript("error"), "idle");
  expect(idle.map((entry) => entry.images)).toEqual([
    ["a.png", "Attachment 2"],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(idle.map((entry) => entry.tool)).toEqual([
    undefined,
    { name: "read", failed: false },
    { name: "bash", failed: true },
    undefined,
    undefined,
    undefined,
  ]);
  expect(idle.map((entry) => entry.worked_ms)).toEqual([
    undefined,
    undefined,
    undefined,
    125000,
    undefined,
    10000,
  ]);
  const running = projectTranscript(transcript("error"), "running");
  expect(running.map((entry) => entry.worked_ms)).toEqual([
    undefined,
    undefined,
    undefined,
    125000,
    undefined,
    undefined,
  ]);

  const time = fakeClock();
  const fake = fakeHost(stateOf([fakeSession("t", "T")]), time.at);
  fake.transcripts.set("ws:t", transcript("running"));
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:t" } });
  await new Promise((resolve) => setImmediate(resolve));
  time.advanceTo(0);
  const before = fake.sent.length;
  fake.transcripts.set("ws:t", transcript("error"));
  fake.setState(stateOf([fakeSession("t", "T")], { revision: 2 }));
  await new Promise((resolve) => setImmediate(resolve));
  time.advanceTo(1000);
  const change = fake.sent.slice(before).map((entry) => entry.message)[0];
  if (change?.type !== "state_change") throw new Error("expected a change");
  expect(change.content.transcript?.entries[0]).toMatchObject({
    index: 2,
    tool: { name: "bash", failed: true },
  });
  view.dispose();
});

test("task members name their lead and the lead lists its pills", () => {
  const link = (
    id: string,
    parent: string,
    child: string,
    workspaceId: string,
    role?: ChildThreadLink["role"],
  ): ChildThreadLink => ({
    id,
    parentWorkspaceId: workspaceId,
    parentSessionId: parent,
    childWorkspaceId: workspaceId,
    childSessionId: child,
    title: child,
    status: "complete",
    ...(role ? { role } : {}),
  });
  const root = workspace("root", "Root", [
    session("P", "Plain parent", 5),
    session("C", "Plain child", 6),
  ]);
  const task = workspace(
    "task",
    "task-wt",
    [
      session("L", "Lead task", 1),
      session("D", "Designer thread", 2),
      session("I", "Implementer thread", 3, { status: "running" }),
      session("R", "Reviewer thread", 4, { archivedAt: iso(0) }),
      session("H1", "Check docs", 2.5),
      session("H2", "Spike parser", 1.5),
    ],
    { kind: "worktree", rootWorkspaceId: "root", usesOpenSpec: true, branchName: "task" },
  );
  const worktree: WorktreeRecord = {
    id: "task-record",
    rootWorkspaceId: "root",
    linkedWorkspaceId: "task",
    name: "task",
    path: "/tmp/task-wt",
    status: "ready",
    branchName: "task",
    updatedAt: iso(0),
  };
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [root, task],
    workspaceOrder: ["root"],
    worktreesByWorkspace: { root: [worktree] },
    childThreadLinks: [
      link("h2", "D", "H2", "task"),
      link("h1", "L", "H1", "task"),
      link("r", "L", "R", "task", "reviewer"),
      link("i", "L", "I", "task", "implementer"),
      link("d", "L", "D", "task", "designer"),
      link("c", "P", "C", "root"),
    ],
    sessionExtensionUiBySession: { "task:D": dialogs(prompt("d1")) },
  } as DesktopAppState;

  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  for (const id of ["task:D", "task:I", "task:H1", "task:H2"]) {
    expect(byId.get(id)?.task_lead, id).toBe("task:L");
  }
  for (const id of ["task:L", "root:P", "root:C"]) {
    expect(byId.get(id), id).toBeDefined();
    expect(byId.get(id)).not.toHaveProperty("task_lead");
  }
  const lead = byId.get("task:L")!;
  expect(lead.task_threads?.map((pill) => [pill.id, pill.label])).toEqual([
    ["task:L", "Lead"],
    ["task:D", "Designer"],
    ["task:I", "Implementer"],
    ["task:H1", "Check docs"],
    ["task:H2", "Spike parser"],
  ]);
  const pill = (id: string) => lead.task_threads?.find((entry) => entry.id === id);
  expect(pill("task:D")).toMatchObject({ needs_you: true });
  expect(pill("task:I")).toMatchObject({ status: "running" });
  expect(pill("task:L")).toMatchObject({ status: "idle", needs_you: true });
  expect(lead.needs_you).toBe(true);
  for (const id of ["task:D", "task:I", "task:H1", "task:H2", "root:P", "root:C"]) {
    expect(byId.get(id), id).not.toHaveProperty("task_threads");
  }
});

test("task pills carry their thread's provider", () => {
  const link = (id: string, child: string, role?: ChildThreadLink["role"]): ChildThreadLink => ({
    id,
    parentWorkspaceId: "task",
    parentSessionId: "L",
    childWorkspaceId: "task",
    childSessionId: child,
    title: child,
    status: "complete",
    ...(role ? { role } : {}),
  });
  const task = workspace(
    "task",
    "task-wt",
    [
      session("L", "Lead task", 1, { config: { provider: "claude-bridge" } }),
      session("D", "Designer thread", 2, {
        config: { provider: "openai" },
        modelProvider: "anthropic",
      }),
      session("I", "Implementer thread", 3, { modelProvider: "anthropic" }),
      session("H", "Check docs", 4),
    ],
    { kind: "worktree", rootWorkspaceId: "root", usesOpenSpec: true, branchName: "task" },
  );
  const root = workspace("root", "Root", []);
  const worktree: WorktreeRecord = {
    id: "task-record",
    rootWorkspaceId: "root",
    linkedWorkspaceId: "task",
    name: "task",
    path: "/tmp/task-wt",
    status: "ready",
    branchName: "task",
    updatedAt: iso(0),
  };
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [root, task],
    workspaceOrder: ["root"],
    worktreesByWorkspace: { root: [worktree] },
    childThreadLinks: [link("d", "D", "designer"), link("i", "I", "implementer"), link("h", "H")],
  } as DesktopAppState;

  const lead = projectThreads(state).threads.find((thread) => thread.id === "task:L")!;
  const pill = (id: string) => lead.task_threads?.find((entry) => entry.id === id);
  expect(lead.task_threads).toHaveLength(4);
  expect(pill("task:L")?.provider).toBe("claude-bridge");
  expect(pill("task:D")?.provider).toBe("openai");
  expect(pill("task:I")?.provider).toBe("anthropic");
  expect(pill("task:H")).not.toHaveProperty("provider");
});

test("a workflow lists its subtask leads as pills and rows flag rolled-up running", () => {
  const link = (
    id: string,
    parent: [string, string],
    child: [string, string],
    role?: ChildThreadLink["role"],
  ): ChildThreadLink => ({
    id,
    parentWorkspaceId: parent[0],
    parentSessionId: parent[1],
    childWorkspaceId: child[0],
    childSessionId: child[1],
    title: child[1],
    status: "complete",
    ...(role ? { role } : {}),
  });
  const main = workspace("main", "Main", [
    session("F", "Run epic TASK-9", 1),
    session("C", "Plain child", 2),
    session("R", "Runs itself", 3, { status: "running" }),
  ]);
  const taskOpts = { kind: "worktree", rootWorkspaceId: "main", usesOpenSpec: true } as const;
  const wt1 = workspace(
    "wt1",
    "wt1",
    [
      session("S1", "Subtask one", 4),
      session("I1", "Implementer one", 5, { status: "running" }),
      session("H1", "Helper one", 6),
      session("S4", "Subtask four", 6, { archivedAt: iso(0) }),
    ],
    taskOpts,
  );
  const wt2 = workspace(
    "wt2",
    "wt2",
    [session("S2", "Subtask two", 7), session("D2", "Designer two", 8)],
    taskOpts,
  );
  const node = (
    taskId: string,
    ordinal: number,
    lead?: { workspaceId: string; sessionId: string },
  ) => ({
    taskId,
    title: taskId,
    ordinal,
    waitsOn: [],
    status: lead ? ("running" as const) : ("waiting" as const),
    ...(lead ? { lead } : {}),
  });
  const workflow: WorkflowView = {
    id: "w",
    workspaceId: "main",
    sessionId: "F",
    parentTask: "TASK-9",
    parentTitle: "Epic",
    concurrency: 3,
    nodes: [
      node("TASK-9.2", 2, { workspaceId: "wt2", sessionId: "S2" }),
      node("TASK-9.1", 1, { workspaceId: "wt1", sessionId: "S1" }),
      node("TASK-9.3", 3),
      node("TASK-9.4", 4, { workspaceId: "wt1", sessionId: "S4" }),
    ],
  };
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [main, wt1, wt2],
    workspaceOrder: ["main"],
    worktreesByWorkspace: {
      main: ["wt1", "wt2"].map((id): WorktreeRecord => ({
        id: `${id}-record`,
        rootWorkspaceId: "main",
        linkedWorkspaceId: id,
        name: id,
        path: `/tmp/${id}`,
        status: "ready",
        branchName: id,
        updatedAt: iso(0),
      })),
    },
    childThreadLinks: [
      link("c", ["main", "F"], ["main", "C"]),
      link("i1", ["wt1", "S1"], ["wt1", "I1"], "implementer"),
      link("h1", ["wt1", "S1"], ["wt1", "H1"]),
      link("d2", ["wt2", "S2"], ["wt2", "D2"], "designer"),
    ],
    workflows: [workflow],
    sessionExtensionUiBySession: { "wt2:D2": dialogs(prompt("d2")) },
  } as DesktopAppState;

  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  const get = (id: string) => byId.get(id)!;
  for (const id of ["wt1:S1", "wt2:S2", "wt1:I1", "wt2:D2", "wt1:H1"]) {
    expect(get(id).workflow_thread, id).toBe("main:F");
  }
  for (const id of ["main:F", "main:C", "main:R"]) {
    expect(get(id), id).not.toHaveProperty("workflow_thread");
  }
  const flow = get("main:F");
  expect(flow.workflow_threads?.map((pill) => [pill.id, pill.label])).toEqual([
    ["main:F", "Workflow"],
    ["wt1:S1", "TASK-9.1"],
    ["wt2:S2", "TASK-9.2"],
  ]);
  const pill = (id: string) => flow.workflow_threads?.find((entry) => entry.id === id)!;
  expect(pill("wt1:S1")).toMatchObject({ status: "idle", rolled_up_running: true });
  expect(pill("wt2:S2").needs_you).toBe(true);
  expect(pill("main:F").rolled_up_running ?? false).toBe(false);
  expect(pill("main:F").needs_you).toBe(true);
  expect(get("wt1:S1").rolled_up_running).toBe(true);
  for (const id of ["main:R", "wt1:I1", "wt2:S2", "wt2:D2", "main:C"]) {
    expect(get(id).rolled_up_running ?? false, id).toBe(false);
  }
  expect(flow.needs_you).toBe(true);
  expect(flow.rolled_up_running ?? false).toBe(false);
  expect(get("wt1:S1").task_threads?.map((entry) => entry.id)).toContain("wt1:I1");
  expect(get("wt1:I1").task_lead).toBe("wt1:S1");

  const calm = { ...state, sessionExtensionUiBySession: {} } as DesktopAppState;
  const calmFlow = projectThreads(calm).threads.find((thread) => thread.id === "main:F")!;
  expect(calmFlow.needs_you).toBe(false);
  expect(calmFlow.rolled_up_running).toBe(true);
  const pinned = {
    ...state,
    workspaces: state.workspaces.map((entry) =>
      entry.id === "wt2"
        ? {
            ...entry,
            sessions: entry.sessions.map((item) =>
              item.id === "S2" ? { ...item, pinnedAt: iso(0) } : item,
            ),
          }
        : entry,
    ),
  } as DesktopAppState;
  const pinnedById = new Map(projectThreads(pinned).threads.map((thread) => [thread.id, thread]));
  expect(pinnedById.get("wt2:S2")?.workflow_thread).toBe("main:F");
  const pinnedFlow = pinnedById.get("main:F")!;
  expect(pinnedFlow.workflow_threads?.map((entry) => entry.id)).toEqual([
    "main:F",
    "wt1:S1",
    "wt2:S2",
  ]);
  expect(pinnedFlow.workflow_threads?.find((entry) => entry.id === "wt2:S2")?.needs_you).toBe(true);
});

function flowFixture(
  nodes: WorkflowView["nodes"],
  extraSessions: Record<string, readonly string[]>,
  workflows: WorkflowView[] = [],
): DesktopAppState {
  const taskOpts = { kind: "worktree", rootWorkspaceId: "main", usesOpenSpec: true } as const;
  const main = workspace("main", "Main", [session("F", "Run epic", 1)]);
  const others = Object.entries(extraSessions).map(([id, names]) =>
    workspace(
      id,
      id,
      names.map((name, index) =>
        session(name, name, 2 + index, name.startsWith("X") ? { archivedAt: iso(0) } : {}),
      ),
      taskOpts,
    ),
  );
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [main, ...others],
    workspaceOrder: ["main"],
    worktreesByWorkspace: {
      main: others.map((other): WorktreeRecord => ({
        id: `${other.id}-record`,
        rootWorkspaceId: "main",
        linkedWorkspaceId: other.id,
        name: other.id,
        path: `/tmp/${other.id}`,
        status: "ready",
        branchName: other.id,
        updatedAt: iso(0),
      })),
    },
    workflows: [
      {
        id: "w",
        workspaceId: "main",
        sessionId: "F",
        parentTask: "TASK-9",
        parentTitle: "Epic",
        concurrency: 3,
        nodes,
      },
      ...workflows,
    ],
  } as DesktopAppState;
}

const flowNode = (taskId: string, ordinal: number, lead?: [string, string]) => ({
  taskId,
  title: taskId,
  ordinal,
  waitsOn: [],
  status: lead ? ("running" as const) : ("waiting" as const),
  ...(lead ? { lead: { workspaceId: lead[0], sessionId: lead[1] } } : {}),
});

test("a subtask lead that runs its own workflow keeps its workflow pills", () => {
  const inner: WorkflowView = {
    id: "w2",
    workspaceId: "wt1",
    sessionId: "S1",
    parentTask: "TASK-9.1",
    parentTitle: "Inner",
    concurrency: 3,
    nodes: [flowNode("TASK-9.1.1", 1, ["wt2", "T1"]), flowNode("TASK-9.1.2", 2, ["wt3", "T2"])],
  };
  const state = flowFixture(
    [flowNode("TASK-9.1", 1, ["wt1", "S1"])],
    { wt1: ["S1"], wt2: ["T1"], wt3: ["T2"] },
    [inner],
  );
  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  expect(byId.get("wt1:S1")?.workflow_thread).toBe("main:F");
  expect(byId.get("wt2:T1")?.workflow_thread).toBe("wt1:S1");
  expect(byId.get("wt3:T2")?.workflow_thread).toBe("wt1:S1");
  const pills = byId.get("wt1:S1")?.workflow_threads;
  expect(pills?.map((pill) => pill.id)).toEqual(["wt1:S1", "wt2:T1", "wt3:T2"]);
  expect(pills?.map((pill) => pill.label)).toEqual(["Workflow", "TASK-9.1.1", "TASK-9.1.2"]);
});

test("a live lead of an archived workflow is a plain row marked workflow_archived", () => {
  const crowd = "\u{1F600}".repeat(120);
  const state = flowFixture(
    [flowNode("TASK-9.1", 1, ["wt1", "L1"])],
    { wt1: ["L1", "D1"], wt2: ["L2"] },
    [
      {
        id: "w2",
        workspaceId: "main",
        sessionId: "G",
        parentTask: "TASK-8",
        parentTitle: "Other",
        concurrency: 3,
        nodes: [flowNode("TASK-8.1", 1, ["wt2", "L2"])],
      },
    ],
  );
  const main = state.workspaces.find((entry) => entry.id === "main")!;
  const crowded = {
    ...state,
    workspaces: [
      {
        ...main,
        sessions: [
          { ...main.sessions[0]!, archivedAt: iso(0) },
          session("G", "Run other epic", 1),
          ...Array.from({ length: 300 }, (_, index) =>
            session(`c${index}`, `${crowd} ${index}`, 10 + index),
          ),
        ],
      },
      ...state.workspaces.filter((entry) => entry.id !== "main"),
    ],
    childThreadLinks: [
      {
        id: "d1",
        parentWorkspaceId: "wt1",
        parentSessionId: "L1",
        childWorkspaceId: "wt1",
        childSessionId: "D1",
        title: "D1",
        status: "complete",
        role: "designer",
      },
    ],
  } as DesktopAppState;
  const projection = projectThreads(crowded);
  const byId = new Map(projection.threads.map((thread) => [thread.id, thread]));
  expect(byId.has("main:F")).toBe(false);
  const l1 = byId.get("wt1:L1")!;
  expect(l1.workflow_archived).toBe(true);
  expect(l1).not.toHaveProperty("workflow_thread");
  expect(l1).not.toHaveProperty("task_lead");
  const d1 = byId.get("wt1:D1")!;
  expect(d1.workflow_archived).toBe(true);
  expect(d1.task_lead).toBe("wt1:L1");
  expect(d1).not.toHaveProperty("workflow_thread");
  const l2 = byId.get("wt2:L2")!;
  expect(l2.workflow_thread).toBe("main:G");
  expect(l2).not.toHaveProperty("workflow_archived");

  const [snapshot] = snapshotMessages(1, { ...projection, cards: [], queue: [], limits: [] });
  const sent = (snapshot as { content: { threads: ThreadSummary[] } }).content.threads.map(
    (thread) => thread.id,
  );
  expect(sent.length).toBeLessThan(projection.threads.length);
  expect(sent).toContain("wt1:L1");
  expect(sent).not.toContain("wt1:D1");
  expect(sent).not.toContain("wt2:L2");
});

test("a workflow with no started leads has only its own pill", () => {
  const state = flowFixture([flowNode("TASK-9.1", 1), flowNode("TASK-9.2", 2, ["wt1", "X4"])], {
    wt1: ["X4"],
  });
  const flow = projectThreads(state).threads.find((thread) => thread.id === "main:F");
  expect(flow?.workflow_threads?.map((pill) => pill.label)).toEqual(["Workflow"]);
});

type PhoneList = { seq: number; projects: Project[]; threads: ThreadSummary[] };

function applyToPhone(phone: PhoneList, message: Message): void {
  if (message.type === "state_snapshot") {
    phone.seq = message.content.seq;
    phone.projects = [...message.content.projects];
    phone.threads = [...message.content.threads];
    return;
  }
  if (message.type !== "state_change") return;
  const change = message.content;
  if (change.base !== phone.seq) throw new Error("base mismatch");
  phone.seq = change.seq;
  if (change.projects) phone.projects = [...change.projects];
  for (const thread of change.threads ?? []) {
    const at = phone.threads.findIndex((candidate) => candidate.id === thread.id);
    if (at >= 0) phone.threads[at] = thread;
    else phone.threads.push(thread);
  }
  const removed = new Set(change.removed_threads ?? []);
  phone.threads = phone.threads.filter((thread) => !removed.has(thread.id));
  if (change.thread_order) {
    const byId = new Map(phone.threads.map((thread) => [thread.id, thread]));
    const ordered = change.thread_order.flatMap((id) => byId.get(id) ?? []);
    const named = new Set(change.thread_order);
    phone.threads = [...ordered, ...phone.threads.filter((thread) => !named.has(thread.id))];
  }
}

function phoneAfter(sent: readonly { message: Message }[]): PhoneList {
  const phone: PhoneList = { seq: 0, projects: [], threads: [] };
  for (const { message } of sent) applyToPhone(phone, message);
  return phone;
}

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));
const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");

function expectEveryMessageFits(sent: readonly { message: Message }[]) {
  for (const { message } of sent)
    expect(messageBytes(message)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
}

function firstSnapshot(sent: readonly { message: Message }[]) {
  const message = sent[0]!.message;
  if (message.type !== "state_snapshot") throw new Error("expected a snapshot");
  return message.content;
}

test("hidden workers do not crowd out an older top-level thread", async () => {
  const title = "x".repeat(120);
  const helpers = Array.from({ length: 120 }, (_, index) =>
    session(`h${index}`, title, 1 + index / 1000),
  );
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("/p", "p", [session("top", title, 10)], { usesOpenSpec: true }),
      workspace("/p/wt", "wt", [session("lead", title, 0.5), ...helpers], {
        kind: "worktree",
        rootWorkspaceId: "/p",
        usesOpenSpec: true,
      }),
    ],
    workspaceOrder: ["/p"],
    worktreesByWorkspace: {
      "/p": [
        {
          id: "wt-record",
          rootWorkspaceId: "/p",
          linkedWorkspaceId: "/p/wt",
          name: "wt",
          path: "/tmp/wt",
          status: "ready",
          branchName: "wt",
          updatedAt: iso(0),
        } as WorktreeRecord,
      ],
    },
    childThreadLinks: helpers.map((helper, index): ChildThreadLink => ({
      id: `link${index}`,
      parentWorkspaceId: "/p/wt",
      parentSessionId: "lead",
      childWorkspaceId: "/p/wt",
      childSessionId: helper.id,
      title: helper.id,
      status: "complete",
    })),
  } as DesktopAppState;
  const time = fakeClock();
  const fake = fakeHost(state, time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: {} });
  await flushPromises();
  const snapshot = firstSnapshot(fake.sent);
  const ids = snapshot.threads.map((thread) => thread.id);
  expect(ids).toContain("/p:top");
  expect(ids).toContain("/p/wt:lead");
  expect(snapshot.projects.map((project) => project.id)).toContain("/p");
  const phone = phoneAfter(fake.sent);
  expect(phone.threads.map((thread) => thread.id)).toEqual(
    projectThreads(state).threads.map((thread) => thread.id),
  );
  expect(phone.threads).toHaveLength(122);
  expectEveryMessageFits(fake.sent);
  view.dispose();
});

test("empty projects do not crowd out a project with a thread", async () => {
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      ...Array.from({ length: 400 }, (_, index) =>
        workspace(`/e${index}`, "\u{1F600}".repeat(120), []),
      ),
      workspace("/p", "p", [session("one", "One", 1)]),
    ],
    workspaceOrder: [...Array.from({ length: 400 }, (_, index) => `/e${index}`), "/p"],
  } as DesktopAppState;
  const time = fakeClock();
  const fake = fakeHost(state, time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: {} });
  await flushPromises();
  const snapshot = firstSnapshot(fake.sent);
  expect(snapshot.projects.map((project) => project.id)).toContain("/p");
  expect(snapshot.threads.map((thread) => thread.id)).toEqual(["/p:one"]);
  const phone = phoneAfter(fake.sent);
  const sidebar = buildThreadSidebarModel(state).folders.map((folder) => folder.id);
  const ids = phone.projects.map((project) => project.id);
  expect(ids).toContain("/p");
  expect(ids).toEqual(sidebar.filter((id) => ids.includes(id)));
  expect(jsonBytes(phone.projects)).toBeLessThanOrEqual(PROJECT_BUDGET_BYTES);
  expectEveryMessageFits(fake.sent);
  view.dispose();
});

test("the first list holds every top-level thread, with needs-you and running threads in the snapshot", async () => {
  const title = "\u{1F600}".repeat(120);
  const sessions = Array.from({ length: 200 }, (_, index) =>
    fakeSession(`t${index}`, title, {
      updatedAt: new Date(Date.UTC(2026, 8, 21, 12, 0, 200 - index)).toISOString(),
      ...(index === 198 ? { status: "running" as const } : {}),
    }),
  );
  const state = stateOf(sessions, {
    sessionExtensionUiBySession: { "ws:t199": dialogs(select("ask")) },
  });
  const time = fakeClock();
  const fake = fakeHost(state, time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: {} });
  await flushPromises();
  const snapshot = firstSnapshot(fake.sent);
  const ids = snapshot.threads.map((thread) => thread.id);
  expect(ids).toContain("ws:t199");
  expect(ids).toContain("ws:t198");
  expect(ids).toEqual(
    Array.from({ length: 200 }, (_, index) => `ws:t${index}`).filter((id) => ids.includes(id)),
  );
  expect(jsonBytes({ projects: snapshot.projects, threads: snapshot.threads })).toBeLessThanOrEqual(
    32768,
  );
  expect(fake.sent.length).toBeGreaterThan(1);
  for (const { message } of fake.sent.slice(1)) {
    expect(message.type).toBe("state_change");
    if (message.type !== "state_change") continue;
    expect(message.content.seq).toBe(snapshot.seq);
    expect(message.content.base).toBe(snapshot.seq);
  }
  expect(phoneAfter(fake.sent).threads.map((thread) => thread.id)).toEqual(
    Array.from({ length: 200 }, (_, index) => `ws:t${index}`),
  );
  expectEveryMessageFits(fake.sent);
  view.dispose();
});

test("a later change keeps every thread when rows grow or many rows come", async () => {
  const title = "\u{1F600}".repeat(120);
  const config = {
    provider: "anthropic",
    modelId: "claude-opus-5-5",
    thinkingLevel: "high",
  } as const;
  const at = (index: number) => new Date(Date.UTC(2026, 8, 21, 12, 0, 1000 - index)).toISOString();
  const old = (withConfig: boolean) =>
    Array.from({ length: 60 }, (_, index) =>
      fakeSession(`o${index}`, title, {
        updatedAt: at(200 + index),
        ...(withConfig ? { config } : {}),
      }),
    );
  const time = fakeClock();
  const fake = fakeHost(stateOf(old(false)), time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: {} });
  await flushPromises();
  const firstCount = fake.sent.length;
  const snapshot = firstSnapshot(fake.sent);
  time.advanceTo(100);
  const added = Array.from({ length: 150 }, (_, index) =>
    fakeSession(`n${index}`, title, { updatedAt: at(index), config }),
  );
  fake.setState(stateOf([...added, ...old(true)], { revision: 2 }));
  await flushPromises();
  const second = fake.sent[firstCount]!.message;
  expect(second.type).toBe("state_snapshot");
  expect((second as { content: { seq: number } }).content.seq).toBe(snapshot.seq + 1);
  for (const { message } of fake.sent.slice(firstCount + 1)) {
    expect(message.type).toBe("state_change");
    const content = (message as { content: { seq: number; base: number } }).content;
    expect(content.seq).toBe(snapshot.seq + 1);
    expect(content.base).toBe(snapshot.seq + 1);
  }
  const phone = phoneAfter(fake.sent);
  expect(phone.threads.map((thread) => thread.id)).toEqual([
    ...added.map((row) => `ws:${row.id}`),
    ...old(true).map((row) => `ws:${row.id}`),
  ]);
  for (const thread of phone.threads) expect(thread.model).toBe("anthropic:claude-opus-5-5");
  expectEveryMessageFits(fake.sent);
  time.advanceTo(200);
  const renamed = [...added, ...old(true)].map((row) =>
    row.id === "o0" ? { ...row, title: "Renamed" } : row,
  );
  fake.setState(stateOf(renamed, { revision: 3 }));
  await flushPromises();
  const newest = fake.sent[fake.sent.length - 1]!.message;
  expect(newest.type).toBe("state_change");
  const tail = (newest as { content: { seq: number; base: number } }).content;
  expect(tail.seq).toBe(snapshot.seq + 2);
  expect(tail.base).toBe(snapshot.seq + 1);
  expect(phoneAfter(fake.sent).threads.find((thread) => thread.id === "ws:o0")?.title).toBe(
    "Renamed",
  );
  view.dispose();
});

test("a large row and the project list never share a message past the limit", () => {
  const title = "\u{1F600}".repeat(120);
  const helpers = Array.from({ length: 105 }, (_, index) => session(`h${index}`, title, 1));
  const empties = Array.from({ length: 25 }, (_, index) => workspace(`/e${index}`, title, []));
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("/p", "p", []),
      ...empties,
      workspace("/p/wt", "wt", [session("lead", "Lead", 0), ...helpers], {
        kind: "worktree",
        rootWorkspaceId: "/p",
        usesOpenSpec: true,
      }),
    ],
    workspaceOrder: ["/p", ...empties.map((empty) => empty.id)],
    worktreesByWorkspace: {
      "/p": [
        {
          id: "wt-record",
          rootWorkspaceId: "/p",
          linkedWorkspaceId: "/p/wt",
          name: "wt",
          path: "/tmp/wt",
          status: "ready",
          branchName: "wt",
          updatedAt: iso(0),
        } as WorktreeRecord,
      ],
    },
    childThreadLinks: helpers.map((helper): ChildThreadLink => ({
      id: helper.id,
      parentWorkspaceId: "/p/wt",
      parentSessionId: "lead",
      childWorkspaceId: "/p/wt",
      childSessionId: helper.id,
      title: helper.title,
      status: "complete",
    })),
  } as DesktopAppState;
  const list = projectThreads(state);
  const lead = list.threads.find((thread) => thread.id === "/p/wt:lead")!;
  expect(lead.task_threads).toHaveLength(106);
  expect(
    messageBytes({ type: "state_change", content: { seq: 1, base: 1, threads: [lead] } }),
  ).toBeLessThan(MAX_PLAINTEXT_BYTES);
  const messages = snapshotMessages(1, { ...list, cards: [], queue: [], limits: [] });
  for (const message of messages)
    expect(messageBytes(message)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);
  const phone = phoneAfter(messages.map((message) => ({ message })));
  expect(phone.threads.map((thread) => thread.id)).toEqual(list.threads.map((thread) => thread.id));
  expect(phone.projects).toEqual(list.projects);
});

test("projects say which header actions the sidebar offers", () => {
  const p1 = workspace("P1", "P1", [session("t1", "One", 1)]);
  const p1wt = workspace("P1-wt", "P1 feature", [session("t2", "Two", 2)], {
    kind: "worktree",
    rootWorkspaceId: "P1",
  });
  const w = workspace("W", "R feature", [session("t3", "Three", 3)], {
    kind: "worktree",
    rootWorkspaceId: "R",
  });
  const record = (id: string, root: string, linked: string): WorktreeRecord => ({
    id,
    rootWorkspaceId: root,
    linkedWorkspaceId: linked,
    name: id,
    path: `/tmp/${id}`,
    status: "ready",
    updatedAt: iso(0),
  });
  const state: DesktopAppState = {
    ...createEmptyDesktopAppState(),
    workspaces: [p1, p1wt, w],
    workspaceOrder: ["P1"],
    worktreesByWorkspace: { P1: [record("wt0", "P1", "P1-wt")], R: [record("wt1", "R", "W")] },
  };
  const { projects } = projectThreads(state);
  expect(projects.map((project) => project.id)).toEqual(["P1", "W"]);
  const [first, second] = projects;
  expect(first?.offers_run).toBe(true);
  expect(first?.offers_remove_worktree).toBeUndefined();
  expect(second?.offers_remove_worktree).toBe(true);
  expect(second?.offers_run).toBeUndefined();
});

const WAKE = "2026-12-24T14:30:00.000Z";

function scheduledTask(
  id: string,
  workspaceId: string,
  sessionId: string,
  status: "active" | "paused" = "active",
): ScheduledTaskRecord {
  return {
    id,
    title: id,
    instruction: "check",
    status,
    schedule: { kind: "interval", everyMs: 600_000 },
    target: { kind: "existing-thread", workspaceId, sessionId },
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T09:00:00.000Z",
    nextRunAt: WAKE,
    runs: [],
  };
}

test("only rows that show a quiet mark carry quiet_mark", () => {
  const base = flowFixture([flowNode("TASK-9.1", 1, ["wt1", "S1"])], { wt1: ["S1"] });
  const [main, wt1] = base.workspaces;
  const state = {
    ...base,
    workspaces: [
      {
        ...main!,
        sessions: [
          ...main!.sessions,
          session("L", "[CI] Add search", 2),
          session("M", "[Merge] Add tags", 3),
          session("R", "[CI] Add maps", 4, { status: "running" }),
          session("Q", "[CI] Add charts", 5),
          session("P", "Sleeper", 6),
          session("P2", "Paused sleeper", 7),
          session("P3", "Pausing sleeper", 8, {
            pause: { state: "paused" },
          } as Partial<SessionRecord>),
          session("P4", "Waiting sleeper", 9, { turnWait: "slot" }),
          session("P5", "[Ready] Ship it", 10),
        ],
      },
      { ...wt1!, sessions: [session("S1", "[CI] Subtask one", 2)] },
    ],
    sessionExtensionUiBySession: { "main:Q": dialogs(select("q")) },
    scheduledTasks: [
      scheduledTask("t1", "main", "P"),
      scheduledTask("t2", "main", "P2", "paused"),
      scheduledTask("t3", "main", "P3"),
      scheduledTask("t4", "main", "P4"),
      scheduledTask("t5", "main", "P5"),
    ],
  } as DesktopAppState;
  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  const get = (id: string) => byId.get(id)!;
  expect(get("main:L").quiet_mark).toEqual({ kind: "ci" });
  expect(get("wt1:S1").quiet_mark).toEqual({ kind: "ci" });
  expect(get("main:F").quiet_mark).toEqual({ kind: "ci", rolled_up: true });
  expect(get("main:P").quiet_mark).toEqual({ kind: "sleeping", wakes_at: WAKE });
  for (const id of ["main:M", "main:R", "main:Q", "main:P2", "main:P3", "main:P4", "main:P5"]) {
    expect(get(id), id).not.toHaveProperty("quiet_mark");
  }
  const flowPill = (id: string) => get("main:F").workflow_threads!.find((pill) => pill.id === id)!;
  expect(flowPill("wt1:S1").quiet_mark).toEqual({ kind: "ci" });
  expect(flowPill("main:F")).not.toHaveProperty("quiet_mark");
});

test("a lead row and its pills carry the babysitter's marks", () => {
  const taskOpts = { kind: "worktree", rootWorkspaceId: "main", usesOpenSpec: true } as const;
  const main = workspace("main", "Main", []);
  const wtT = workspace(
    "wtT",
    "wtT",
    [session("T", "[Merge] Tidy it", 1), session("BT", "Babysitter T", 2)],
    taskOpts,
  );
  const wtC = workspace(
    "wtC",
    "wtC",
    [session("C", "[CI] Ship it", 1), session("BC", "Babysitter C", 2)],
    taskOpts,
  );
  const link = (id: string, ws: string, parent: string, child: string): ChildThreadLink => ({
    id,
    parentWorkspaceId: ws,
    parentSessionId: parent,
    childWorkspaceId: ws,
    childSessionId: child,
    title: child,
    status: "complete",
    role: "babysitter",
  });
  const state = {
    ...createEmptyDesktopAppState(),
    workspaces: [main, wtT, wtC],
    workspaceOrder: ["main"],
    worktreesByWorkspace: {
      main: ["wtT", "wtC"].map((id): WorktreeRecord => ({
        id: `${id}-record`,
        rootWorkspaceId: "main",
        linkedWorkspaceId: id,
        name: id,
        path: `/tmp/${id}`,
        status: "ready",
        branchName: id,
        updatedAt: iso(0),
      })),
    },
    childThreadLinks: [link("a", "wtT", "T", "BT"), link("b", "wtC", "C", "BC")],
    scheduledTasks: [scheduledTask("tt", "wtT", "BT"), scheduledTask("tc", "wtC", "BC")],
  } as DesktopAppState;
  const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
  const pill = (lead: string, id: string) =>
    byId.get(lead)!.task_threads!.find((entry) => entry.id === id)!;
  expect(byId.get("wtT:T")!.quiet_mark).toEqual({
    kind: "sleeping",
    rolled_up: true,
    wakes_at: WAKE,
  });
  expect(pill("wtT:T", "wtT:BT").quiet_mark).toEqual({ kind: "sleeping", wakes_at: WAKE });
  expect(pill("wtT:T", "wtT:T")).not.toHaveProperty("quiet_mark");
  expect(byId.get("wtC:C")!.quiet_mark).toEqual({ kind: "ci" });
  expect(pill("wtC:C", "wtC:C").quiet_mark).toEqual({ kind: "ci" });
  expect(pill("wtC:C", "wtC:BC").quiet_mark).toEqual({ kind: "ci", wakes_at: WAKE });
});

test("a workflow thread carries the sidebar's progress text", () => {
  const nodes = (third: "running" | "merged"): WorkflowView["nodes"] => [
    { ...flowNode("TASK-9.1", 1), status: "merged" },
    { ...flowNode("TASK-9.2", 2), status: "failed" },
    { ...flowNode("TASK-9.3", 3, ["wt1", "S"]), status: third },
    flowNode("TASK-9.4", 4),
  ];
  const stateOf = (third: "running" | "merged") => {
    const base = flowFixture(nodes(third), { wt1: ["S"] });
    return {
      ...base,
      workspaces: base.workspaces.map((entry) =>
        entry.id === "main"
          ? { ...entry, sessions: [...entry.sessions, session("P", "Plain", 9)] }
          : entry,
      ),
    } as DesktopAppState;
  };
  const textOf = (state: DesktopAppState) =>
    buildThreadSidebarModel(state).recencyOrder.find((entry) => entry.session.id === "F")!
      .workflowProgress;
  const summaries = (state: DesktopAppState) =>
    new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));

  const running = stateOf("running");
  const before = summaries(running);
  expect(before.get("main:F")?.workflow_progress).toBe("1 of 4 merged - 1 failed - 1 running");
  expect(before.get("main:F")?.workflow_progress).toBe(textOf(running));
  expect(before.get("main:P")).not.toHaveProperty("workflow_progress");
  expect(before.get("wt1:S")).not.toHaveProperty("workflow_progress");

  const merged = stateOf("merged");
  const after = summaries(merged).get("main:F");
  expect(after?.workflow_progress).toBe("2 of 4 merged - 1 failed");
  expect(after?.workflow_progress).toBe(textOf(merged));
});

test("a skipped subtask reaches the phone as a waiting row that reads Skipped", () => {
  const base = fixtureState();
  const node = (taskId: string, ordinal: number, status: "merged" | "skipped") => ({
    taskId,
    title: taskId,
    ordinal,
    waitsOn: [],
    status,
  });
  const state: DesktopAppState = {
    ...base,
    workflows: [
      {
        ...base.workflows[0]!,
        nodes: [node("TASK-1.1", 1, "merged"), node("TASK-1.2", 2, "skipped")],
      },
    ],
  };
  const board = projectWorkflow(state, { workspaceId: "p1", sessionId: "wf" }, new Set())!;
  expect(board).toMatchObject({ merged: 1, failed: 0 });
  expect(board.steps[0]!.rows[1]).toMatchObject({ kind: "waiting", label: "Skipped" });
});

test("each row carries its pause and its pause action", () => {
  const root = { workspaceId: "p1", sessionId: "R", title: "R" };
  const thread = (id: string, extra: Partial<SessionRecord>) => session(id, id, 1, extra);
  const state: DesktopAppState = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("p1", "P1", [
        thread("R", { status: "running", pauseAvailable: true }),
        thread("G", { status: "running", pause: { state: "pausing" } }),
        thread("P", { pause: { state: "paused" } }),
        thread("C", { pause: { state: "paused", root } }),
        thread("D", { pause: { state: "paused", cause: "disk" } }),
        thread("E", { status: "running", pause: { state: "pausing", cause: "disk" } }),
        thread("W", { pause: { state: "paused", cause: "disk-cleared" } }),
        thread("Q", { pause: { state: "paused" } }),
        thread("I", {}),
      ]),
    ],
    workspaceOrder: ["p1"],
    sessionExtensionUiBySession: { "p1:Q": dialogs(select("q1")) },
  };
  const rows = new Map(projectThreads(state).threads.map((row) => [row.title, row]));
  const pairs = Object.fromEntries(
    ["R", "G", "P", "C", "D", "E", "W", "Q", "I"].map((id) => [
      id,
      [rows.get(id)!.pause, rows.get(id)!.pause_action],
    ]),
  );
  expect(pairs).toEqual({
    R: [undefined, "pause"],
    G: ["pausing", undefined],
    P: ["paused", "resume"],
    C: ["paused", undefined],
    D: ["paused_disk", "resume_anyway"],
    E: ["pausing", undefined],
    W: ["paused", "resume"],
    Q: ["paused", "resume"],
    I: [undefined, undefined],
  });
  expect([...rows.values()].filter((row) => row.needs_you).map((row) => row.title)).toEqual(["Q"]);
});

test("a workflow thread is projected without a working stage", () => {
  const merged = {
    url: "https://github.com/acme/widgets/pull/7",
    repository: "acme/widgets",
    number: 7,
    state: "merged" as const,
  };
  const base = flowFixture([flowNode("TASK-9.1", 1, ["wt1", "S"])], { wt1: ["S"] });
  const stages = (title: string, pullRequests?: (typeof merged)[]) => {
    const state = {
      ...base,
      workspaces: base.workspaces.map((entry) =>
        entry.id === "main"
          ? {
              ...entry,
              sessions: [
                session("F", title, 1, { pullRequests }),
                session("P", "[Discuss] Plain", 9),
              ],
            }
          : { ...entry, sessions: [session("S", "[Build] TASK-9.1: First", 2)] },
      ),
    } as DesktopAppState;
    const byId = new Map(projectThreads(state).threads.map((thread) => [thread.id, thread]));
    return ["main:F", "wt1:S", "main:P"].map((id) => [byId.get(id)?.title, byId.get(id)?.stage]);
  };
  const others = [
    ["First", "build"],
    ["Plain", "discuss"],
  ];
  expect(stages("[Discuss] Epic")).toEqual([["Epic", undefined], ...others]);
  expect(stages("[Discuss] Epic", [merged])).toEqual([["Epic", undefined], ...others]);
  expect(stages("[Done] Epic")).toEqual([["Epic", "done"], ...others]);
});
