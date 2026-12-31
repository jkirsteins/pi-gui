import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type SessionExtensionUiStateRecord,
  type SessionRecord,
} from "../../contracts/desktop-state";
import type { WorkflowView } from "../../contracts/workflows";
import { ProviderLimitTracker } from "../../electron/conversation/provider-limits";
import { PhoneView } from "../../electron/remote/phone-view";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { designTabs } from "../../../../plugins/lifecycle/src/ask";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const idle = (title: string, id: string, hour: number) =>
  session(id, title, { updatedAt: `2026-09-21T${String(hour).padStart(2, "0")}:00:00.000Z` });

const flush = () => new Promise((resolve) => setImmediate(resolve));
const userRow = (text: string) =>
  ({
    kind: "message",
    id: text,
    role: "user",
    text,
    createdAt: "2026-09-21T12:00:00.000Z",
  }) as unknown as TranscriptMessage;

test("every subscribe gets a snapshot and changes are numbered and batched", async () => {
  const time = fakeClock();
  const sessions = [idle("A", "a", 13), idle("B", "b", 12), idle("C", "c", 11)];
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  const view = new PhoneView(fake.host, time.clock);
  const subscribe: Message = { type: "subscribe", content: {} };

  expect(fake.sent).toEqual([]);
  view.receive(subscribe);
  expect(fake.sent.map((entry) => [entry.at, entry.message.type])).toEqual([[0, "state_snapshot"]]);
  const snapshot = fake.sent[0]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(snapshot.content.seq).toBe(1);
  expect(snapshot.content.threads.map((thread) => thread.id)).toEqual(["ws:a", "ws:b", "ws:c"]);

  time.advanceTo(10);
  fake.setState(
    stateOf([sessions[0]!, { ...sessions[1]!, title: "B one" }, sessions[2]!], { revision: 2 }),
  );
  time.advanceTo(20);
  const renamed = [sessions[0]!, { ...sessions[1]!, title: "B two" }, sessions[2]!];
  fake.setState(stateOf(renamed, { revision: 3 }));
  time.advanceTo(49);
  expect(fake.sent).toHaveLength(1);
  time.advanceTo(50);
  expect(fake.sent).toHaveLength(2);
  expect(fake.sent[1]).toEqual({
    at: 50,
    message: {
      type: "state_change",
      content: {
        seq: 2,
        base: 1,
        threads: [
          { id: "ws:b", project_id: "ws", title: "B two", status: "idle", needs_you: false },
        ],
      },
    },
  });

  time.advanceTo(70);
  const archived = [
    renamed[0]!,
    renamed[1]!,
    { ...renamed[2]!, archivedAt: "2026-09-21T14:00:00.000Z" },
  ];
  fake.setState(stateOf(archived, { revision: 4 }));
  time.advanceTo(99);
  expect(fake.sent).toHaveLength(2);
  time.advanceTo(100);
  expect(fake.sent[2]).toEqual({
    at: 100,
    message: { type: "state_change", content: { seq: 3, base: 2, removed_threads: ["ws:c"] } },
  });

  time.advanceTo(200);
  fake.setState(stateOf(archived, { revision: 5, composerDraftSyncNonce: 9 }));
  time.advanceTo(259);
  expect(fake.sent).toHaveLength(3);

  time.advanceTo(260);
  const ui: SessionExtensionUiStateRecord = {
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs: [
      { kind: "select", requestId: "q", title: "Which?", options: ["x", "y"], askUser: true },
    ],
  };
  const asking = stateOf(archived, { revision: 6, sessionExtensionUiBySession: { "ws:b": ui } });
  fake.replaceState(asking);
  fake.emitUi({ sessionKey: "ws:b", revision: 6, ui });
  expect(fake.sent).toHaveLength(4);
  expect(fake.sent[3]).toEqual({
    at: 260,
    message: {
      type: "state_change",
      content: {
        seq: 4,
        base: 3,
        threads: [
          { id: "ws:b", project_id: "ws", title: "B two", status: "idle", needs_you: true },
        ],
      },
    },
  });

  time.advanceTo(400);
  view.receive(subscribe);
  expect(fake.sent).toHaveLength(5);
  const last = fake.sent[4]!;
  expect(last.at).toBe(400);
  if (last.message.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(last.message.content.seq).toBe(5);
  expect(last.message.content.threads.map((thread) => [thread.id, thread.title])).toEqual([
    ["ws:a", "A"],
    ["ws:b", "B two"],
  ]);

  fake.transcripts.set("ws:a", [userRow("a one")]);
  time.advanceTo(410);
  view.receive(subscribe);
  time.advanceTo(420);
  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await flush();
  time.advanceTo(449);
  await flush();
  expect(fake.sent).toHaveLength(5);
  time.advanceTo(450);
  await flush();
  expect(fake.sent).toHaveLength(6);
  const shared = fake.sent[5]!.message;
  if (shared.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(shared.content.seq).toBe(6);
  expect(shared.content.transcript?.thread).toBe("ws:a");
  view.dispose();
});

test("slow, failed and returning transcript reads never leave the phone with a wrong transcript", async () => {
  const time = fakeClock();
  const sessions = [idle("A", "a", 13), idle("B", "b", 12)];
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  fake.transcripts.set("ws:a", [userRow("a one")]);
  fake.transcripts.set("ws:b", [userRow("b one")]);
  let releaseB!: () => void;
  const heldB = new Promise<void>((resolve) => {
    releaseB = resolve;
  });
  let failA = false;
  const host = {
    ...fake.host,
    getThreadTranscript: async (ref: { workspaceId: string; sessionId: string }) => {
      const key = `${ref.workspaceId}:${ref.sessionId}`;
      if (key === "ws:b") await heldB;
      if (key === "ws:a" && failA) throw new Error("unreadable");
      return fake.transcripts.get(key);
    },
  };
  const view = new PhoneView(host, time.clock);
  const last = () => fake.sent[fake.sent.length - 1]!.message;
  const transcriptThread = (message: Message) =>
    message.type === "state_snapshot" ? message.content.transcript?.thread : undefined;

  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await flush();
  expect(fake.sent).toHaveLength(1);

  time.advanceTo(10);
  fake.setState(stateOf([{ ...sessions[0]!, title: "A renamed" }, sessions[1]!], { revision: 2 }));
  await flush();
  time.advanceTo(20);
  view.receive({ type: "subscribe", content: { thread: "ws:b" } });
  time.advanceTo(59);
  await flush();
  expect(fake.sent).toHaveLength(1);
  time.advanceTo(60);
  releaseB();
  await flush();
  time.advanceTo(110);
  await flush();
  expect(fake.sent).toHaveLength(2);
  expect(last().type).toBe("state_snapshot");
  expect(transcriptThread(last())).toBe("ws:b");

  const archivedB = { ...sessions[1]!, archivedAt: "2026-09-21T14:00:00.000Z" };
  const renamedA = { ...sessions[0]!, title: "A renamed" };
  fake.setState(stateOf([renamedA, archivedB], { revision: 3 }));
  await flush();
  time.advanceTo(170);
  await flush();
  fake.transcripts.set("ws:b", [userRow("b changed")]);
  fake.setState(stateOf([renamedA, sessions[1]!], { revision: 4 }));
  await flush();
  time.advanceTo(230);
  await flush();
  const returned = last();
  if (returned.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(returned.content.transcript?.thread).toBe("ws:b");
  expect(returned.content.transcript?.entries.map((entry) => entry.text)).toEqual(["b changed"]);

  failA = true;
  const before = fake.sent.length;
  view.receive({ type: "subscribe", content: { thread: "ws:a" } });
  await flush();
  time.advanceTo(290);
  await flush();
  expect(fake.sent).toHaveLength(before + 1);
  const failed = last();
  if (failed.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(failed.content.threads.length).toBeGreaterThan(0);
  expect(failed.content.transcript).toBeUndefined();

  failA = false;
  fake.setState(stateOf([renamedA, sessions[1]!], { revision: 5 }));
  await flush();
  time.advanceTo(350);
  await flush();
  expect(fake.sent).toHaveLength(before + 2);
  expect(transcriptThread(last())).toBe("ws:a");
  view.dispose();
});

test("a card opens, its sections page in full and it closes, in numbered changes", async () => {
  const changeDir = path.resolve(
    __dirname,
    "../../../../openspec/changes/archive/2026-12-09-pi-runtime-process",
  );
  const tabs = designTabs(changeDir);
  expect(tabs.map((tab) => tab.label)).toHaveLength(3);
  const title = "Approve design: Runtime process";
  const question = { kind: "confirm", title, message: "Design is ready.", tabs };
  const record = (outcome?: unknown) =>
    ({
      kind: "question",
      id: "question:ask1",
      requestId: "ask1",
      createdAt: "2026-09-21T12:00:00.000Z",
      question,
      ...(outcome ? { outcome } : {}),
    }) as unknown as TranscriptMessage;
  const dialog = (open: boolean): SessionExtensionUiStateRecord => ({
    instanceId: "i",
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs: open
      ? [{ kind: "confirm", requestId: "ask1", title, message: "Design is ready.", tabs }]
      : [],
  });
  const stateWith = (open: boolean, revision: number) =>
    stateOf([idle("T", "t", 12)], {
      revision,
      sessionExtensionUiBySession: open ? { "ws:t": dialog(true) } : {},
    });

  const time = fakeClock();
  const fake = fakeHost(stateWith(false, 1), time.at);
  fake.transcripts.set("ws:t", [userRow("hello")]);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:t" } });
  await flush();
  expect(fake.sent.map((entry) => entry.message.type)).toEqual(["state_snapshot"]);

  time.advanceTo(100);
  fake.transcripts.set("ws:t", [userRow("hello"), record()]);
  fake.setState(stateWith(true, 2));
  await flush();
  time.advanceTo(150);
  const opened = fake.sent[1]!.message;
  if (opened.type !== "state_change") throw new Error("expected a change");
  expect(opened.content).toMatchObject({
    seq: 2,
    base: 1,
    threads: [{ id: "ws:t", needs_you: true }],
    cards: [{ id: "ask1", thread: "ws:t", heading: title, options: ["Confirm"], close: "cancel" }],
    transcript: {
      thread: "ws:t",
      start: 1,
      entries: [{ index: 1, kind: "question", text: title }],
    },
  });
  expect(opened.content.transcript!.entries[0]!.question).toEqual({
    id: "ask1",
    sections: tabs.map((tab) => tab.label),
  });

  const limit = 65519;
  let designPages = 0;
  tabs.forEach((tab, section) => {
    let joined = "";
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
      const before = fake.sent.length;
      view.receive({
        type: "section_request",
        content: { thread: "ws:t", question: "ask1", section, offset },
      });
      const page = fake.sent[before]!.message;
      if (page.type !== "section_page") throw new Error("expected a page");
      expect(Buffer.byteLength(JSON.stringify(page), "utf8")).toBeLessThanOrEqual(limit);
      expect(page.content).toMatchObject({ thread: "ws:t", question: "ask1", section, offset });
      total = page.content.total;
      joined += page.content.text;
      offset += Buffer.byteLength(page.content.text, "utf8");
      if (tab.label === "Design") designPages += 1;
      expect(page.content.text.length).toBeGreaterThan(0);
    }
    expect(joined).toBe(tab.markdown);
  });
  expect(designPages).toBeGreaterThanOrEqual(2);

  const sentBefore = fake.sent.length;
  const request = (thread: string, q: string, section: number, offset: number) =>
    view.receive({ type: "section_request", content: { thread, question: q, section, offset } });
  const design = tabs[2]!.markdown;
  const inside =
    design.indexOf("\u2014") >= 0
      ? Buffer.byteLength(design.slice(0, design.indexOf("\u2014")), "utf8") + 1
      : -1;
  request("ws:t", "nope", 0, 0);
  request("ws:t", "ask1", 3, 0);
  request("ws:t", "ask1", 0, Buffer.byteLength(tabs[0]!.markdown, "utf8") + 1);
  request("ws:other", "ask1", 0, 0);
  if (inside > 0) request("ws:t", "ask1", 2, inside);
  expect(fake.sent).toHaveLength(sentBefore);

  const heldHost = {
    ...fake.host,
    getThreadTranscript: (r: { sessionId: string }) =>
      r.sessionId === "u"
        ? new Promise<never>(() => undefined)
        : fake.host.getThreadTranscript(r as never),
  };
  fake.replaceState(
    stateOf([idle("T", "t", 12), idle("U", "u", 11)], {
      revision: 2,
      sessionExtensionUiBySession: { "ws:t": dialog(true) },
    }),
  );
  const heldView = new PhoneView(heldHost, time.clock);
  heldView.receive({ type: "subscribe", content: { thread: "ws:t" } });
  await flush();
  const beforeHeld = fake.sent.length;
  heldView.receive({ type: "subscribe", content: { thread: "ws:u" } });
  heldView.receive({
    type: "section_request",
    content: { thread: "ws:t", question: "ask1", section: 0, offset: 0 },
  });
  expect(fake.sent).toHaveLength(beforeHeld);
  heldView.dispose();
  fake.replaceState(stateWith(true, 2));

  time.advanceTo(200);
  fake.transcripts.set("ws:t", [userRow("hello"), record({ type: "picked", option: "Confirm" })]);
  fake.setState(stateWith(false, 3));
  await flush();
  time.advanceTo(250);
  const closed = fake.sent.at(-1)!.message;
  if (closed.type !== "state_change") throw new Error("expected a change");
  expect(closed.content).toMatchObject({
    seq: 3,
    base: 2,
    threads: [{ id: "ws:t", needs_you: false }],
    cards: [],
    transcript: { start: 1, entries: [{ question: { id: "ask1", outcome: "Confirm" } }] },
  });
  for (const sent of fake.sent) {
    expect(Buffer.byteLength(JSON.stringify(sent.message), "utf8")).toBeLessThanOrEqual(limit);
  }
  view.dispose();
});

test("limit lines are projected and kept current", () => {
  const time = fakeClock();
  const wallStart = Date.parse("2026-12-14T14:45:00.000Z");
  const fake = fakeHost(stateOf([idle("A", "a", 13)], { revision: 1 }), time.at);
  const view = new PhoneView(fake.host, { ...time.clock, wallNow: () => wallStart + time.at() });
  const subscribe: Message = { type: "subscribe", content: {} };
  view.receive(subscribe);
  expect(fake.sent.map((entry) => entry.message.type)).toEqual(["state_snapshot"]);

  const refused = [
    {
      provider: "anthropic",
      billing: "plan" as const,
      kind: "refused" as const,
      resetsAt: new Date(wallStart + 150_000).toISOString(),
      stoppedThreads: 0,
    },
  ];
  const sessions = [idle("A", "a", 13)];
  fake.setState(stateOf(sessions, { revision: 2, providerLimits: refused }));
  time.advanceTo(50);
  const limitsOf = (index: number) => {
    const message = fake.sent[index]!.message;
    if (message.type !== "state_change") throw new Error("expected a change");
    return message.content.limits;
  };
  expect(limitsOf(1)).toHaveLength(1);
  expect(limitsOf(1)![0]).toMatchObject({ tone: "error", title: "Anthropic plan limit reached" });
  expect(limitsOf(1)![0]!.detail).toMatch(/\(in 3 min\)\.$/);

  const beforeRefresh = fake.sent.length;
  time.advanceTo(59_999);
  expect(fake.sent).toHaveLength(beforeRefresh);
  time.advanceTo(60_000);
  expect(fake.sent).toHaveLength(beforeRefresh + 1);
  expect(limitsOf(beforeRefresh)![0]!.detail).toMatch(/\(in 2 min\)\.$/);

  view.receive(subscribe);
  time.advanceTo(60_050);
  const snapshot = fake.sent.at(-1)!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(snapshot.content.limits).toHaveLength(1);
  expect(snapshot.content.limits![0]!.detail).toMatch(/\(in 2 min\)\.$/);

  fake.setState(stateOf(sessions, { revision: 3, providerLimits: [] }));
  time.advanceTo(60_150);
  const last = fake.sent.at(-1)!.message;
  if (last.type !== "state_change") throw new Error("expected a change");
  expect(last.content.limits).toEqual([]);

  const count = fake.sent.length;
  time.advanceTo(200_000);
  expect(fake.sent).toHaveLength(count);
  view.dispose();
});

test("the approaching line reaches the phone updates and clears at the reset", async () => {
  const time = fakeClock();
  const sessions = [idle("A", "a", 13)];
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  const view = new PhoneView(fake.host, { ...time.clock, wallNow: Date.now });
  view.receive({ type: "subscribe", content: {} });
  let revision = 1;
  const tracker = new ProviderLimitTracker({
    changed: (providerLimits) => {
      revision += 1;
      fake.setState(stateOf(sessions, { revision, providerLimits }));
    },
    started: () => undefined,
  });
  const reset = Date.now() + 4_000;
  const read = (usedPercent: number) => {
    tracker.handle({
      type: "providerLimit",
      sessionRef: { workspaceId: "ws", sessionId: "a" },
      timestamp: new Date().toISOString(),
      provider: "claude-bridge",
      model: "m",
      modelName: "M",
      billing: "plan",
      state: "plan",
      limits: [{ windowMinutes: 300, usedPercent, resetsAt: new Date(reset).toISOString() }],
    });
    time.advanceTo(time.at() + 50);
  };
  const lastLimits = () => {
    const message = fake.sent.at(-1)!.message;
    if (message.type !== "state_change") throw new Error("expected a change");
    return message.content.limits?.map(({ tone, title }) => ({ tone, title }));
  };
  const line = (percent: number) => ({
    tone: "warning",
    title: `Anthropic plan: ${percent}% of 5-hour limit used`,
  });

  read(82);
  expect(lastLimits()).toEqual([line(82)]);
  read(90);
  expect(lastLimits()).toEqual([line(90)]);
  await expect.poll(() => revision, { timeout: reset - Date.now() + 3_000 }).toBe(4);
  time.advanceTo(time.at() + 50);
  expect(lastLimits()).toEqual([]);
  view.dispose();
  tracker.dispose();
});

test("the disk line goes to the phone first and clears", () => {
  const time = fakeClock();
  const wallStart = Date.parse("2026-12-14T14:45:00.000Z");
  const refused = [
    {
      provider: "anthropic",
      billing: "plan" as const,
      kind: "refused" as const,
      resetsAt: new Date(wallStart + 150_000).toISOString(),
      stoppedThreads: 0,
    },
  ];
  const sessions = [idle("A", "a", 13)];
  const fake = fakeHost(
    stateOf(sessions, {
      revision: 1,
      providerLimits: refused,
      diskSpace: { level: "low", freeBytes: 40_400_000_000, resumeAtGb: 52 },
    }),
    time.at,
  );
  const view = new PhoneView(fake.host, { ...time.clock, wallNow: () => wallStart + time.at() });
  view.receive({ type: "subscribe", content: {} });
  const snapshot = fake.sent[0]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(snapshot.content.limits?.map((line) => line.title)).toEqual([
    "Low disk space: 40 GB free",
    "Anthropic plan limit reached",
  ]);
  expect(snapshot.content.limits?.[0]).toEqual({
    tone: "warning",
    title: "Low disk space: 40 GB free",
    detail: "Scheduled runs, reviewers and babysitters wait until 52 GB is free.",
  });
  const lastChange = () => {
    const message = fake.sent.at(-1)!.message;
    if (message.type !== "state_change") throw new Error("expected a change");
    return message.content;
  };

  fake.setState(
    stateOf(sessions, {
      revision: 2,
      providerLimits: refused,
      diskSpace: { level: "critical", freeBytes: 8_000_000_000, resumeAtGb: 12 },
    }),
  );
  time.advanceTo(50);
  expect(lastChange().limits?.[0]).toEqual({
    tone: "error",
    title: "Disk almost full: 8.0 GB free",
    detail:
      "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.",
  });

  fake.setState(stateOf(sessions, { revision: 3, providerLimits: refused }));
  time.advanceTo(100);
  expect(lastChange().limits?.map((line) => line.title)).toEqual(["Anthropic plan limit reached"]);
  view.dispose();
});

test("failed setup steps project their summary and their raw error", async () => {
  const time = fakeClock();
  const errors = [
    "Command failed: git -C /r worktree add -b pi/x /w HEAD\nPreparing worktree (new branch 'pi/x')\nfatal: cannot lock ref 'refs/heads/pi/x': unable to create directory for .git/refs/heads/pi/x: No space left on device\n",
    "Command failed: git -C /r worktree add -b pi/x /w HEAD\nPreparing worktree (new branch 'pi/x')\nfatal: could not create leading directories of '.git/worktrees/w': Not a directory\n",
    "ENOSPC: no space left on device, write",
    "Command failed: git -C /r worktree add /w HEAD\n",
    "x".repeat(3000),
  ];
  const starts = errors.map((error, index) => ({
    id: `P1:uuid-${index}`,
    workspaceId: "P1",
    sessionId: `uuid-${index}`,
    rootWorkspaceId: "P1",
    environment: "worktree" as const,
    prompt: "Hi",
    createdAt: "2026-09-21T12:00:00.000Z",
    status: "failed" as const,
    error,
    steps: [
      {
        id: "flags" as const,
        state: "done" as const,
        startedAt: "2026-09-21T12:00:00.000Z",
        durationMs: 1,
      },
      {
        id: "worktree" as const,
        state: "failed" as const,
        startedAt: "2026-09-21T12:00:00.000Z",
        durationMs: 2,
      },
    ],
  }));
  const base = stateOf([]);
  const failed: { text: string; error: string | undefined; doneError: string | undefined }[] = [];
  for (const start of starts) {
    const fake = fakeHost(
      {
        ...base,
        workspaces: [{ ...base.workspaces[0]!, id: "P1" }],
        workspaceOrder: ["P1"],
        threadStarts: [start],
      },
      time.at,
    );
    const view = new PhoneView(fake.host, time.clock);
    view.receive({ type: "subscribe", content: { thread: start.id } });
    await flush();
    const message = fake.sent.at(-1)!.message;
    if (message.type !== "state_snapshot") throw new Error("expected a snapshot");
    const entries = message.content.transcript?.entries ?? [];
    expect(entries.map((entry) => entry.tool?.error)[1]).toBeUndefined();
    const entry = entries.find((candidate) => candidate.tool?.failed)!;
    failed.push({
      text: entry.text,
      error: entry.tool?.error,
      doneError: entries.find((candidate) => candidate.tool && !candidate.tool.failed)?.tool?.error,
    });
    view.dispose();
  }
  expect(failed.map((entry) => entry.text)).toEqual([
    "Creating worktree failed. Disk full: free up space on your Mac.",
    "Creating worktree failed. fatal: could not create leading directories of '.git/worktrees/w': Not a directory",
    "Creating worktree failed. Disk full: free up space on your Mac.",
    "Creating worktree failed. Command failed: git -C /r worktree add /w HEAD",
    `Creating worktree failed. ${"x".repeat(197)}...`,
  ]);
  expect(failed.slice(0, 4).map((entry) => entry.error)).toEqual(errors.slice(0, 4));
  expect(failed[4]!.error).toBe("x".repeat(2000));
  expect(failed.every((entry) => entry.doneError === undefined)).toBe(true);
});

test("a starting thread whose worktree step failed is listed as failed with the error in its transcript", async () => {
  const time = fakeClock();
  const base = stateOf([]);
  const start = {
    id: "P1:uuid-1",
    workspaceId: "P1",
    sessionId: "uuid-1",
    rootWorkspaceId: "P1",
    environment: "worktree" as const,
    prompt: "Hi",
    createdAt: "2026-09-21T12:00:00.000Z",
    status: "failed" as const,
    error: "worktree add failed",
    steps: [
      {
        id: "flags" as const,
        state: "done" as const,
        startedAt: "2026-09-21T12:00:00.000Z",
        durationMs: 1,
      },
      {
        id: "worktree" as const,
        state: "failed" as const,
        startedAt: "2026-09-21T12:00:00.000Z",
        durationMs: 2,
      },
    ],
  };
  const fake = fakeHost(
    {
      ...base,
      workspaces: [{ ...base.workspaces[0]!, id: "P1" }],
      workspaceOrder: ["P1"],
      threadStarts: [start],
    },
    time.at,
  );
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "P1:uuid-1" } });
  await flush();
  const snapshot = fake.sent[0]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(snapshot.content.threads).toEqual([
    { id: "P1:uuid-1", project_id: "P1", title: "New thread", status: "failed", needs_you: false },
  ]);
  const entries = snapshot.content.transcript?.entries ?? [];
  expect(snapshot.content.transcript?.thread).toBe("P1:uuid-1");
  expect(entries.map((entry) => entry.text)).toEqual([
    "Hi",
    "Checking extension flags",
    "Creating worktree failed. worktree add failed",
  ]);
  expect(entries.slice(1).map((entry) => entry.tool?.failed)).toEqual([false, true]);
  expect(entries.some((entry) => entry.streaming)).toBe(false);
  view.dispose();
});

test("a start hides its session on the phone until it ends", async () => {
  const time = fakeClock();
  const start = {
    id: "ws:s1",
    workspaceId: "ws",
    sessionId: "s1",
    rootWorkspaceId: "ws",
    environment: "local" as const,
    prompt: "Hi",
    createdAt: "2026-09-21T12:00:00.000Z",
    status: "running" as const,
    steps: [],
  };
  const fake = fakeHost(stateOf([session("s1", "New thread")], { threadStarts: [start] }), time.at);
  fake.transcripts.set("ws:s1", [userRow("from the session")]);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:s1" } });
  await flush();
  const snapshot = fake.sent[0]!.message;
  if (snapshot.type !== "state_snapshot") throw new Error("expected a snapshot");
  const listed = snapshot.content.threads.filter((thread) => thread.id === "ws:s1");
  expect(listed).toHaveLength(1);
  expect(listed[0]).toMatchObject({ title: "New thread", status: "running" });
  expect(snapshot.content.transcript?.entries[0]).toMatchObject({ kind: "user", text: "Hi" });
  view.dispose();
});

const TASK_PATH = "/tmp/intent-task";

/** A task worktree with a lead and a designer worker; `leadTitle` changes when the lead is renamed. */
function taskState(leadTitle: string, revision: number, extra: Partial<DesktopAppState> = {}) {
  return {
    ...createEmptyDesktopAppState(),
    revision,
    workspaces: [
      {
        id: "wt",
        name: "Task",
        path: TASK_PATH,
        lastOpenedAt: "2026-01-01T00:00:00.000Z",
        kind: "worktree",
        isGitRepository: true,
        usesOpenSpec: true,
        sessions: [idle(leadTitle, "lead", 13), idle("Designer", "worker", 12)],
      },
    ],
    workspaceOrder: ["wt"],
    childThreadLinks: [
      {
        id: "l1",
        parentWorkspaceId: "wt",
        parentSessionId: "lead",
        childWorkspaceId: "wt",
        childSessionId: "worker",
      },
    ],
    ...extra,
  } as DesktopAppState;
}

test("the phone gets the worker's intent and the confirmed understanding live", async () => {
  const time = fakeClock();
  const fake = fakeHost(taskState("[Discuss] Intent demo", 1), time.at);
  fake.transcripts.set("wt:lead", [userRow("Show the goal.")]);
  fake.transcripts.set("wt:worker", [userRow("Role: designer")]);
  fake.taskStates.set(TASK_PATH, {});
  const view = new PhoneView(fake.host, time.clock);

  view.receive({ type: "subscribe", content: { thread: "wt:worker" } });
  await flush();
  const first = fake.sent[0]!.message;
  if (first.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(first.content.intent).toEqual({ kind: "unconfirmed", text: "Show the goal." });

  time.advanceTo(10);
  fake.taskStates.set(TASK_PATH, { understanding: "## Goal\n\nShow it." });
  fake.setState(taskState("[Design] Intent demo", 2));
  await flush();
  time.advanceTo(100);
  await flush();
  const changes = fake.sent.slice(1).map((entry) => entry.message);
  expect(changes).toHaveLength(1);
  const change = changes[0]!;
  if (change.type !== "state_change") throw new Error("expected a change");
  expect(change.content.intent).toEqual({
    kind: "understanding",
    text: "## Goal\n\nShow it.",
  });

  const before = fake.sent.length;
  view.receive({ type: "subscribe", content: {} });
  await flush();
  time.advanceTo(200);
  const bare = fake.sent[before]!.message;
  if (bare.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(bare.content.intent).toBeUndefined();
  view.dispose();
});

test("a long intent is cut and every message still fits", async () => {
  const time = fakeClock();
  const sessions = Array.from({ length: 400 }, (_, index) =>
    idle(`Thread ${index} with a long enough title to take room in the list`, `t${index}`, 10),
  );
  const fake = fakeHost(stateOf(sessions, { revision: 1 }), time.at);
  fake.transcripts.set("ws:t0", [userRow("first")]);
  fake.taskStates.set("/tmp/project", { understanding: "é".repeat(20000) });
  const state = stateOf(sessions, { revision: 1 });
  const task = {
    ...state,
    workspaces: [{ ...state.workspaces[0]!, kind: "worktree" as const, usesOpenSpec: true }],
  };
  fake.replaceState(task);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:t0" } });
  await flush();
  time.advanceTo(100);
  await flush();
  const messages = fake.sent.map((entry) => entry.message);
  expect(messages.length).toBeGreaterThan(0);
  for (const message of messages) {
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(65519);
  }
  const snapshotSeq = (messages[0] as Extract<Message, { type: "state_snapshot" }>).content.seq;
  const carriers = messages.filter(
    (message) =>
      (message.type === "state_snapshot" || message.type === "state_change") &&
      message.content.seq === snapshotSeq &&
      message.content.intent !== undefined,
  );
  expect(carriers).toHaveLength(1);
  const carrier = carriers[0]!;
  if (carrier.type !== "state_snapshot" && carrier.type !== "state_change") throw new Error("x");
  const intent = carrier.content.intent!;
  expect(intent.kind).toBe("understanding");
  expect(intent.text.endsWith(" [trimmed]")).toBe(true);
  expect(Buffer.byteLength(intent.text, "utf8")).toBeLessThanOrEqual(16394);
  expect(intent.text.slice(0, -" [trimmed]".length)).toMatch(/^é+$/);
  view.dispose();
});

test("an intent of control characters is cut by its JSON size", async () => {
  const time = fakeClock();
  const sessions = [idle("T", "t0", 10)];
  const base = stateOf(sessions, { revision: 1 });
  const task = (revision: number) => ({
    ...base,
    revision,
    workspaces: [{ ...base.workspaces[0]!, kind: "worktree" as const, usesOpenSpec: true }],
  });
  const fake = fakeHost(task(1), time.at);
  fake.transcripts.set("ws:t0", [userRow("first")]);
  fake.taskStates.set("/tmp/project", { understanding: "\u001b".repeat(16384) });
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:t0" } });
  await flush();
  time.advanceTo(100);
  await flush();
  fake.taskStates.set("/tmp/project", {
    understanding: "x".repeat(16384) + "\u001b".repeat(16384),
  });
  fake.setState(task(2));
  await flush();
  time.advanceTo(200);
  await flush();
  const messages = fake.sent.map((entry) => entry.message);
  for (const message of messages) {
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(65519);
  }
  const intents = messages.flatMap((message) =>
    (message.type === "state_snapshot" || message.type === "state_change") && message.content.intent
      ? [message.content.intent]
      : [],
  );
  expect(intents).toHaveLength(2);
  for (const intent of intents) {
    expect(intent.text.endsWith(" [trimmed]")).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(intent.text), "utf8")).toBeLessThanOrEqual(
      16384 + 2 + " [trimmed]".length,
    );
  }
  view.dispose();
});

test("the phone follows a task state write that changes no title", async () => {
  const time = fakeClock();
  const fake = fakeHost(taskState("[Discuss] Intent demo", 1), time.at);
  fake.transcripts.set("wt:lead", [userRow("Show the goal.")]);
  fake.taskStates.set(TASK_PATH, {});
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "wt:lead" } });
  await flush();
  const before = fake.sent.length;

  fake.taskStates.set(TASK_PATH, { understanding: "## Goal" });
  const next = taskState("[Discuss] Intent demo", 2);
  fake.setState({
    ...next,
    workspaces: next.workspaces.map((workspace) => ({ ...workspace, taskStateRevision: 1 })),
  });
  await flush();
  time.advanceTo(100);
  await flush();
  const sent = fake.sent.slice(before).map((entry) => entry.message);
  expect(sent).toHaveLength(1);
  const change = sent[0]!;
  if (change.type !== "state_change") throw new Error("expected a change");
  expect(change.content.intent).toEqual({ kind: "understanding", text: "## Goal" });
  expect(change.content.threads).toBeUndefined();
  view.dispose();
});

test("a start repeated on a new phone connection gets the first start's answer", async () => {
  const fake = fakeHost(stateOf([session("s1", "T")]));
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let starts = 0;
  fake.host.start.startThread = async () => {
    starts += 1;
    await gate;
    return { workspaceId: "ws", sessionId: "started" };
  };
  const startMessage: Message = {
    type: "start_thread",
    content: {
      id: "s-0000000000000000view-a",
      project: "ws",
      environment: "local",
      kind: "spec",
      text: "Hi",
    },
  };
  const first = new PhoneView(fake.host);
  first.receive(startMessage);
  first.dispose();
  const second = new PhoneView(fake.host);
  second.receive(startMessage);
  release();
  await flush();
  await flush();
  expect(starts).toBe(1);
  expect(fake.sent.map((entry) => entry.message)).toEqual([
    {
      type: "command_result",
      content: { id: "s-0000000000000000view-a", ok: true, thread: "ws:started" },
    },
  ]);
  second.dispose();
});

type BoardNode = WorkflowView["nodes"][number];

const confirmUi = (requestId: string, title: string, message: string) =>
  ({
    instanceId: "i",
    statuses: [],
    widgets: [],
    notices: [],
    pendingDialogs: [{ kind: "confirm", requestId, title, message }],
  }) as SessionExtensionUiStateRecord;

function boardState(
  sessions: readonly SessionRecord[],
  nodes: readonly BoardNode[],
  extra: Partial<DesktopAppState> = {},
  milestones?: readonly string[],
): DesktopAppState {
  const base = stateOf(sessions, { revision: 1 });
  return {
    ...base,
    workspaces: [{ ...base.workspaces[0]!, kind: "worktree" as const, usesOpenSpec: true }],
    workflows: [
      {
        id: "wf",
        workspaceId: "ws",
        sessionId: "w",
        parentTask: "TASK-1",
        parentTitle: "Epic",
        concurrency: 1,
        ...(milestones ? { milestones } : {}),
        nodes,
      },
    ],
    ...extra,
  };
}

const subtask = (
  n: number,
  status: BoardNode["status"],
  extra: Partial<BoardNode> = {},
): BoardNode => ({
  taskId: `TASK-1.${n}`,
  title: ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"][n] ?? `Task ${n}`,
  ordinal: n,
  waitsOn: [],
  status,
  ...extra,
});

const boardOf = (message: Message) => {
  if (message.type !== "state_snapshot" && message.type !== "state_change")
    throw new Error("expected a snapshot or change");
  return message.content.workflow;
};

test("the phone gets the workflow board as the desktop computes it, live", async () => {
  const time = fakeClock();
  const sessions = [idle("Epic", "w", 13), idle("Lead", "l", 12), idle("Plain", "p", 11)];
  const nodes = [
    subtask(1, "running", { lead: { workspaceId: "ws", sessionId: "l" } }),
    subtask(2, "merged", { lead: { workspaceId: "ws", sessionId: "gone" } }),
    subtask(3, "failed", { error: "Gate failed." }),
    subtask(4, "waiting", { waitsOn: ["TASK-1.1"] }),
    subtask(5, "waiting", { waitsOn: ["TASK-1.1", "TASK-1.3"] }),
    subtask(6, "waiting", { waitsOn: ["TASK-1.2"] }),
  ];
  const withCard = (revision: number, open: boolean, list = sessions) =>
    boardState(
      list,
      nodes,
      {
        revision,
        sessionExtensionUiBySession: open
          ? { "ws:l": confirmUi("r1", "Approve design: First", "Two scenarios.") }
          : {},
      },
      ["Plans", "Checkout"],
    );
  const fake = fakeHost(withCard(1, true), time.at);
  fake.transcripts.set("ws:w", [userRow("Run the epic")]);
  fake.transcripts.set("ws:p", [userRow("Plain thread")]);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:w" } });
  await flush();
  const board = boardOf(fake.sent[0]!.message)!;
  expect(board).toMatchObject({
    parent_task: "TASK-1",
    total: 6,
    merged: 1,
    needs_you: 1,
    running: 0,
    failed: 1,
    slots: 1,
    concurrency: 1,
  });
  expect(board.attention).toEqual([
    { task_id: "TASK-1.3", title: "Third", kind: "failed" },
    { task_id: "TASK-1.1", title: "First", kind: "needs_you", lead: "ws:l" },
  ]);
  expect(board.steps).toEqual([
    {
      name: "Plans",
      rows: [
        {
          task_id: "TASK-1.1",
          title: "First",
          kind: "needs_you",
          label: "Needs you",
          lead: "ws:l",
        },
        { task_id: "TASK-1.2", title: "Second", kind: "done", label: "Done" },
        {
          task_id: "TASK-1.3",
          title: "Third",
          kind: "failed",
          label: "Failed",
          error: "Gate failed.",
        },
      ],
    },
    {
      name: "Checkout",
      after: ["TASK-1.1"],
      rows: [
        { task_id: "TASK-1.4", title: "Fourth", kind: "waiting", label: "Waiting" },
        {
          task_id: "TASK-1.5",
          title: "Fifth",
          kind: "waiting",
          label: "Blocked: TASK-1.3 ended without a merge",
        },
        { task_id: "TASK-1.6", title: "Sixth", kind: "queued", label: "Ready - queued" },
      ],
    },
  ]);
  expect(board.approvals).toEqual([
    { thread: "ws:l", card: "r1", title: "First", message: "Two scenarios." },
  ]);

  time.advanceTo(100);
  fake.setState(
    withCard(
      2,
      true,
      sessions.map((entry) => (entry.id === "p" ? { ...entry, title: "Plain two" } : entry)),
    ),
  );
  await flush();
  time.advanceTo(200);
  const titleChange = fake.sent[1]!.message;
  if (titleChange.type !== "state_change") throw new Error("expected a change");
  expect(titleChange.content.workflow).toBeUndefined();
  expect("workflow" in titleChange.content).toBe(false);

  fake.setState(withCard(3, false));
  await flush();
  time.advanceTo(300);
  const closed = boardOf(fake.sent[2]!.message)!;
  expect(closed).toMatchObject({ needs_you: 0, running: 1 });
  expect(closed.attention?.map((item) => item.task_id)).toEqual(["TASK-1.3"]);
  expect(closed.steps[0]!.rows[0]).toMatchObject({
    task_id: "TASK-1.1",
    kind: "running",
    label: "Running",
  });
  expect(closed.approvals).toBeUndefined();

  const before = fake.sent.length;
  view.receive({ type: "subscribe", content: { thread: "ws:p" } });
  await flush();
  expect(boardOf(fake.sent[before]!.message)).toBeUndefined();
  view.dispose();
});

test("a large board is cut and every message still fits", async () => {
  const time = fakeClock();
  const sessions = Array.from({ length: 400 }, (_, index) =>
    idle(`Thread ${index} with a long enough title to take room in the list`, `t${index}`, 10),
  );
  const lead = (n: number) => ({ workspaceId: "ws", sessionId: `t${n}` });
  const failed = Array.from({ length: 37 }, (_, index) =>
    subtask(index + 1, "failed", {
      taskId: `TASK-1.${index + 1}`,
      title: "t".repeat(300),
      error: "e".repeat(5000),
    }),
  );
  const running = [1, 2, 3].map((n) =>
    subtask(37 + n, "running", { taskId: `TASK-1.${37 + n}`, lead: lead(n) }),
  );
  const ui = Object.fromEntries(
    [1, 2, 3].map((n) => [
      `ws:t${n}`,
      confirmUi(`r${n}`, "Approve design: Big", "m".repeat(20000)),
    ]),
  );
  const big = boardState(
    sessions.map((entry) => (entry.id === "t0" ? { ...entry, id: "w" } : entry)),
    [...failed, ...running],
    { sessionExtensionUiBySession: ui },
  );
  const fake = fakeHost(big, time.at);
  fake.transcripts.set("ws:w", [userRow("first")]);
  fake.taskStates.set("/tmp/project", { understanding: "é".repeat(20000) });
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:w" } });
  await flush();
  time.advanceTo(100);
  await flush();
  const messages = fake.sent.map((entry) => entry.message);
  for (const message of messages) {
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(65519);
  }
  const first = messages[0]!;
  if (first.type !== "state_snapshot") throw new Error("expected a snapshot");
  const carriers = messages.filter(
    (message): message is Extract<Message, { type: "state_snapshot" | "state_change" }> =>
      (message.type === "state_snapshot" || message.type === "state_change") &&
      message.content.seq === first.content.seq,
  );
  expect(carriers.some((message) => message.content.intent !== undefined)).toBe(true);
  const board = carriers.flatMap((message) => message.content.workflow ?? [])[0]!;
  expect(board).toBeDefined();
  for (const row of board.steps.flatMap((step) => step.rows)) {
    expect(Array.from(row.title).length).toBeLessThanOrEqual(120);
    if (row.error !== undefined) {
      expect(row.error.endsWith(" [trimmed]")).toBe(true);
      expect(Buffer.byteLength(row.error, "utf8")).toBeLessThanOrEqual(512 + 10);
    }
  }
  expect(board.approvals).toHaveLength(3);
  for (const approval of board.approvals!) {
    expect(approval.message.endsWith(" [trimmed]")).toBe(true);
    expect(Buffer.byteLength(approval.message, "utf8")).toBeLessThanOrEqual(1024 + 10);
  }
  view.dispose();

  const huge = boardState(
    sessions.map((entry) => (entry.id === "t0" ? { ...entry, id: "w" } : entry)),
    Array.from({ length: 1000 }, (_, index) =>
      subtask(index + 1, "waiting", { taskId: `TASK-1.${index + 1}`, title: "h".repeat(120) }),
    ),
  );
  const second = fakeHost(huge, time.at);
  second.transcripts.set("ws:w", [userRow("first")]);
  const other = new PhoneView(second.host, time.clock);
  other.receive({ type: "subscribe", content: { thread: "ws:w" } });
  await flush();
  time.advanceTo(300);
  await flush();
  const sent = second.sent.map((entry) => entry.message);
  const ids = new Set<string>();
  for (const message of sent) {
    expect(Buffer.byteLength(JSON.stringify(message), "utf8")).toBeLessThanOrEqual(65519);
    if (message.type === "state_snapshot" || message.type === "state_change") {
      expect(message.content.workflow).toBeUndefined();
      for (const thread of message.content.threads) ids.add(thread.id);
    }
  }
  expect(ids.size).toBe(400);
  other.dispose();
});

test("a board that stops fitting is cleared on the phone", async () => {
  const time = fakeClock();
  const sessions = [idle("Epic", "w", 13)];
  const small = [subtask(1, "failed", { error: "Gate failed." })];
  const fake = fakeHost(boardState(sessions, small, { revision: 1 }), time.at);
  fake.transcripts.set("ws:w", [userRow("Run the epic")]);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:w" } });
  await flush();
  expect(boardOf(fake.sent[0]!.message)).toBeDefined();

  const big = Array.from({ length: 100 }, (_, index) =>
    subtask(index + 1, "failed", { taskId: `TASK-1.${index + 1}`, error: "e".repeat(5000) }),
  );
  time.advanceTo(100);
  fake.setState(boardState(sessions, big, { revision: 2 }));
  await flush();
  time.advanceTo(200);
  await flush();
  const later = fake.sent.slice(1).map((entry) => entry.message);
  const snapshot = later.find((message) => message.type === "state_snapshot");
  if (snapshot?.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect("workflow" in snapshot.content).toBe(false);
  view.dispose();
});

test("a failed transcript read sends no board", async () => {
  const time = fakeClock();
  const sessions = [idle("Epic", "w", 13)];
  const nodes = [subtask(1, "failed", { error: "Gate failed." })];
  const fake = fakeHost(boardState(sessions, nodes, { revision: 1 }), time.at);
  const read = fake.host.getThreadTranscript;
  let failing = true;
  fake.host.getThreadTranscript = async (ref) => {
    if (failing) throw new Error("read failed");
    return read(ref);
  };
  fake.transcripts.set("ws:w", [userRow("Run the epic")]);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:w" } });
  await flush();
  const first = fake.sent[0]!.message;
  if (first.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(first.content.cards).toBeUndefined();
  expect("workflow" in first.content).toBe(false);

  failing = false;
  time.advanceTo(100);
  fake.setState(boardState(sessions, nodes, { revision: 2 }));
  await flush();
  time.advanceTo(200);
  await flush();
  const resent = fake.sent
    .slice(1)
    .map((entry) => entry.message)
    .find((message) => message.type === "state_snapshot");
  if (resent?.type !== "state_snapshot") throw new Error("expected a snapshot");
  expect(resent.content.transcript?.thread).toBe("ws:w");
  expect(resent.content.workflow).toBeDefined();
  view.dispose();
});

test("a cut failure summary keeps whole characters", async () => {
  const time = fakeClock();
  const error = "x".repeat(196) + "\u{1F600}".repeat(10);
  const start = {
    id: "P1:uuid-1",
    workspaceId: "P1",
    sessionId: "uuid-1",
    rootWorkspaceId: "P1",
    environment: "worktree" as const,
    prompt: "Hi",
    createdAt: "2026-09-21T12:00:00.000Z",
    status: "failed" as const,
    error,
    steps: [
      {
        id: "worktree" as const,
        state: "failed" as const,
        startedAt: "2026-09-21T12:00:00.000Z",
        durationMs: 2,
      },
    ],
  };
  const base = stateOf([]);
  const fake = fakeHost(
    {
      ...base,
      workspaces: [{ ...base.workspaces[0]!, id: "P1" }],
      workspaceOrder: ["P1"],
      threadStarts: [start],
    },
    time.at,
  );
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: { thread: start.id } });
  await flush();
  const message = fake.sent.at(-1)!.message;
  if (message.type !== "state_snapshot") throw new Error("expected a snapshot");
  const entry = (message.content.transcript?.entries ?? []).find((e) => e.tool?.failed)!;
  const text = (JSON.parse(JSON.stringify({ text: entry.text })) as { text: string }).text;
  expect(text).toBe("Creating worktree failed. " + "x".repeat(196) + "\u{1F600}" + "...");
  expect(text).not.toMatch(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u,
  );
  view.dispose();
});

test("a phone from version 17 gets the MCP waits, and an older phone does not", async () => {
  const sessions = [idle("A", "a", 13)];
  const needsSignIn = {
    id: "mcp-wait:1",
    server: "srv",
    state: "needs-sign-in" as const,
    error: "The user denied access",
  };
  const link = { url: "https://a.test/authorize", redirect: "http://127.0.0.1:5000/callback" };
  const signInOpen = {
    id: "mcp-wait:1",
    server: "srv",
    state: "sign-in-open" as const,
    signIn: link,
  };

  const run = async (phoneVersion: number) => {
    const time = fakeClock();
    let revision = 1;
    const state = (waits: DesktopAppState["mcpWaitsBySession"][string]) =>
      stateOf(sessions, {
        revision: revision++,
        mcpWaitsBySession: waits.length > 0 ? { "ws:a": waits } : {},
      });
    const fake = fakeHost(state([]), time.at);
    const view = new PhoneView({ ...fake.host, phoneVersion }, time.clock);
    const settle = async () => {
      await flush();
      time.advanceTo(time.at() + 100);
      await flush();
    };
    const subscribe: Message = { type: "subscribe", content: { thread: "ws:a" } };
    view.receive(subscribe);
    await settle();
    for (const waits of [[needsSignIn], [signInOpen]]) {
      fake.setState(state(waits));
      await settle();
    }
    view.receive(subscribe);
    await settle();
    fake.setState(state([]));
    await settle();
    view.dispose();
    return fake.sent.map((entry) => entry.message);
  };

  const wired = { id: "mcp-wait:1", server: "srv" };
  const needs = { ...wired, state: "needs_sign_in", error: "The user denied access" };
  const open = { ...wired, state: "sign_in_open", sign_in: link };
  const waitsOf = (message: Message) =>
    message.type === "state_change" || message.type === "state_snapshot"
      ? message.content.mcp_waits
      : undefined;
  const needsYou = (messages: Message[]) =>
    messages.flatMap((message) =>
      message.type === "state_change" || message.type === "state_snapshot"
        ? (message.content.threads ?? []).map((thread) => thread.needs_you)
        : [],
    );

  const newer = await run(17);
  expect(newer.map((message) => [message.type, waitsOf(message)])).toEqual([
    ["state_snapshot", undefined],
    ["state_change", [needs]],
    ["state_change", [open]],
    ["state_snapshot", [open]],
    ["state_change", []],
  ]);
  expect(needsYou(newer)).toEqual([false, true, true, false]);

  const older = await run(16);
  expect(JSON.stringify(older)).not.toContain("mcp_waits");
  expect(needsYou(older)).toEqual([false, true, true, false]);
});
