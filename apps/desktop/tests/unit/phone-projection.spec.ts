import { expect, test } from "@playwright/test";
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
import { PhoneView } from "../../electron/remote/phone-view";
import { projectThreads, projectTranscript } from "../../electron/remote/phone-projection";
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

function rowOf(entries: readonly ThreadListEntry[], key: string): ThreadListEntry | undefined {
  for (const entry of entries) {
    if (`${entry.workspaceId}:${entry.session.id}` === key) return entry;
    const nested = rowOf(entry.children ?? [], key);
    if (nested) return nested;
  }
  return undefined;
}

function fixtureState(): DesktopAppState {
  const p1 = workspace("p1", "P1", [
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
  ]);
  const p2 = workspace("p2", "P2", [session("p2-thread", "P2 thread", 11)]);
  const p3 = workspace("p3", "P3", [session("p3-old", "P3 old", 12, { archivedAt: iso(0) })]);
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
    worktreesByWorkspace: { p1: [worktree] },
    childThreadLinks: [childLink],
    workflows: [workflow],
    sessionExtensionUiBySession: {
      "p1:asking": dialogs(select("a1")),
      "p1:child": dialogs(select("c1")),
      "p1:done": dialogs(select("d1")),
      "p1:lead": dialogs(confirm("l1")),
    },
  } as DesktopAppState;
}

test("the projection lists projects and threads with the mvp fields", () => {
  const state = fixtureState();
  const { projects, threads } = projectThreads(state);

  expect(projects).toEqual([
    { id: "p2", name: "P2" },
    { id: "p1", name: "P1" },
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
  expect(threads.length).toBeLessThanOrEqual(100);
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
  expect(fake.sent).toHaveLength(2);
  const replaced = fake.sent[1]!.message;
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
  expect(capped.content.threads.map((thread) => thread.id)).toEqual(
    Array.from({ length: 100 }, (_, index) => `ws:t${index}`),
  );
  shortView.dispose();
});
