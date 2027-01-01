import { expect, test } from "@playwright/test";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread, TranscriptMessage } from "../../contracts/desktop-state";
import { createOrchestrationOwner } from "../../electron/orchestration/app-store-orchestration";
import { archiveOrderUnder } from "../../contracts/archive-family";
import { createWorkspaceOwner } from "../../electron/workspace/app-store-workspace";
import {
  createOrchestrationRuntimeTools,
  type OrchestrationRuntimeBridge,
} from "../../electron/orchestration/orchestration-runtime";

const timestamp = "2026-10-26T00:00:00.000Z";

function link(id: string, parentSessionId: string): OrchestrationChildThread {
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId,
    childWorkspaceId: "ws",
    childSessionId: id,
    title: id,
    goal: id,
    status: "complete",
    latestTranscript: "",
    transcript: [],
    evidence: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

const workerReply: readonly TranscriptMessage[] = [
  { kind: "message", id: "reply", role: "assistant", createdAt: timestamp, text: "Done." },
];

interface FixtureOptions {
  readonly onEnsureSessionReady?: () => void;
  readonly status?: string;
  readonly lastRunOutcome?: "completed" | "failed" | "stopped" | "incomplete";
  readonly queuedMessages?: number;
  readonly transcript?: readonly TranscriptMessage[];
  readonly archiveIdleSession?: (ref: SessionRef) => Promise<void>;
  readonly workflow?: {
    readonly owner?: string;
    readonly leads: readonly string[];
    readonly workerLinks: readonly { parent: string; child: string }[];
    readonly archived?: readonly string[];
    readonly titles?: Readonly<Record<string, string>>;
    readonly running?: readonly string[];
  };
}

function fixture(options: FixtureOptions = {}) {
  let children: readonly OrchestrationChildThread[] = [
    link("child", "parent"),
    link("grandchild", "child"),
  ];
  const archivedAt = new Map<string, string>([
    ["grandchild", timestamp],
    ...(options.workflow?.archived ?? []).map((id): [string, string] => [id, timestamp]),
  ]);
  const treeState = {
    workflows: options.workflow
      ? [
          {
            workspaceId: "ws",
            sessionId: options.workflow.owner ?? "child",
            nodes: options.workflow.leads.map((id) => ({
              lead: { workspaceId: "ws", sessionId: id },
            })),
          },
        ]
      : [],
    childThreadLinks: [
      ...(options.workflow?.owner === "parent"
        ? []
        : [
            {
              parentWorkspaceId: "ws",
              parentSessionId: "parent",
              childWorkspaceId: "ws",
              childSessionId: "child",
            },
          ]),
      ...(options.workflow
        ? []
        : [
            {
              parentWorkspaceId: "ws",
              parentSessionId: "child",
              childWorkspaceId: "ws",
              childSessionId: "grandchild",
            },
          ]),
      ...(options.workflow?.workerLinks ?? []).map((entry) => ({
        parentWorkspaceId: "ws",
        parentSessionId: entry.parent,
        childWorkspaceId: "ws",
        childSessionId: entry.child,
      })),
    ],
  };
  const archiveWrites: string[] = [];
  const archiving = new Set<string>();
  const host = {
    initialize: async () => undefined,
    orchestrationChildren: () => children,
    orchestrationState: () => ({ workspaces: [], orchestrationChildren: children }),
    replaceOrchestrationChildren: (next: readonly OrchestrationChildThread[]) => {
      children = next;
    },
    archiveOrderUnder: (ref: SessionRef) => archiveOrderUnder(treeState, ref),
    runSlowStep: <T>(_lane: string, work: () => Promise<T>) => work(),
    beginArchiving: (ref: SessionRef) => void archiving.add(sessionKey(ref)),
    endArchiving: (ref: SessionRef) => void archiving.delete(sessionKey(ref)),
    sessionFromState: (ref: SessionRef) => ({
      title: options.workflow?.titles?.[ref.sessionId] ?? ref.sessionId,
      status: options.workflow?.running?.includes(ref.sessionId)
        ? "running"
        : (options.status ?? "idle"),
      updatedAt: timestamp,
      ...(archivedAt.has(ref.sessionId) ? { archivedAt: archivedAt.get(ref.sessionId) } : {}),
    }),
    ensureSessionReady: async () => {
      options.onEnsureSessionReady?.();
      return undefined;
    },
    lastRunOutcome: () => options.lastRunOutcome ?? ("completed" as const),
    archiveIdleSession:
      options.archiveIdleSession ??
      (async (ref: SessionRef) => {
        archiveWrites.push(sessionKey(ref));
        archivedAt.set(ref.sessionId, timestamp);
      }),
    turnStartPending: () => false,
    withdrawTurnStart: () => false,
    getQueuedComposerMessages: () =>
      Array.from({ length: options.queuedMessages ?? 0 }, (_, index) => ({ id: `q${index}` })),
    transcriptFor: () => options.transcript ?? workerReply,
    schedulePersistUiState: () => undefined,
    persistUiState: async () => undefined,
    emit: () => undefined,
  };
  return {
    owner: createOrchestrationOwner(
      host as unknown as Parameters<typeof createOrchestrationOwner>[0],
    ),
    archivedAt,
    archiveWrites,
    archiving,
  };
}

const parentRef = { workspaceId: "ws", sessionId: "parent" };

test("a finished child with only archived children is archived", async () => {
  const f = fixture({ onEnsureSessionReady: () => undefined });
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
  expect(result.details.archived).toEqual(["child"]);
  expect(f.archiveWrites).toEqual([sessionKey({ workspaceId: "ws", sessionId: "child" })]);
});

test("a grandchild restored while the child opens is archived with the child", async () => {
  const f = fixture({
    // The user restores the grandchild while a cold child session is being opened.
    onEnsureSessionReady: () => f.archivedAt.delete("grandchild"),
  });
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
  expect(result.details.archived).toEqual(["child"]);
  expect(f.archiveWrites).toEqual([
    sessionKey({ workspaceId: "ws", sessionId: "grandchild" }),
    sessionKey({ workspaceId: "ws", sessionId: "child" }),
  ]);
});

test("a child the user archived while it opened is not archived again", async () => {
  const f = fixture({ onEnsureSessionReady: () => f.archivedAt.set("child", timestamp) });
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
  expect(result.details.skipped).toEqual([
    { threadId: "child", reason: "Child thread is already archived." },
  ]);
  expect(f.archiveWrites).toEqual([]);
});

async function archiveOne(options: FixtureOptions) {
  const f = fixture(options);
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
  return { ...f, result };
}

const childKey = sessionKey({ workspaceId: "ws", sessionId: "child" });

for (const [name, options] of [
  ["a failed idle child is archived", { status: "failed", lastRunOutcome: "failed" }],
  ["a stopped idle child is archived without stop_child_thread", { lastRunOutcome: "stopped" }],
  ["an incomplete idle child is archived", { lastRunOutcome: "incomplete" }],
] as const) {
  test(name, async () => {
    const f = await archiveOne(options);
    expect(f.result.details.archived).toEqual(["child"]);
    expect(f.result.details.skipped).toEqual([]);
    expect(f.archiveWrites).toEqual([childKey]);
  });
}

for (const [name, options, reason] of [
  [
    "a running child is refused",
    { status: "running" },
    "Child thread is running or has queued messages; it was not archived.",
  ],
  [
    "a child with queued messages is refused",
    { queuedMessages: 1 },
    "Child thread is running or has queued messages; it was not archived.",
  ],
  [
    "a child that has not started is refused",
    { transcript: [] },
    "Child thread has not started its work; it was not archived.",
  ],
] as const) {
  test(name, async () => {
    const f = await archiveOne(options);
    expect(f.result.details.archived).toEqual([]);
    expect(f.result.details.skipped).toEqual([{ threadId: "child", reason }]);
    expect(f.archiveWrites).toEqual([]);
  });
}

test("a child that starts a turn before the write is refused", async () => {
  // The real app-to-driver path: the orchestration owner's archive goes through the
  // workspace owner, which must call the driver's idle guard, never the unguarded archive.
  const reason = "The thread is running, waiting, or has queued messages; it was not archived.";
  let running = false;
  const guardedWrites: string[] = [];
  const unguardedWrites: string[] = [];
  const driver = {
    archiveSession: async (ref: SessionRef) => {
      unguardedWrites.push(sessionKey(ref));
    },
    archiveSessionIfIdle: async (ref: SessionRef) => {
      if (running) throw new Error(reason);
      guardedWrites.push(sessionKey(ref));
    },
  };
  const workspaceOwner = createWorkspaceOwner({
    driver,
    initialize: async () => undefined,
    clearPendingAutoTitle: () => undefined,
    unpinSession: () => undefined,
    refreshState: async () => ({}),
    runClosingTurn: async () => undefined,
  } as unknown as Parameters<typeof createWorkspaceOwner>[0]);
  const f = await archiveOne({
    archiveIdleSession: async (ref) => {
      // The app's idle check has passed; now the child starts a turn.
      running = true;
      await workspaceOwner.archiveIdleSession(ref);
    },
  });
  expect(f.result.details.archived).toEqual([]);
  expect(f.result.details.skipped).toEqual([{ threadId: "child", reason }]);
  expect(guardedWrites).toEqual([]);
  expect(unguardedWrites).toEqual([]);
});

const workflowOptions = {
  leads: ["lead-1", "lead-2", "lead-3"],
  workerLinks: [{ parent: "lead-1", child: "designer-1" }],
  archived: ["lead-3"],
};

test("an idle workflow child is archived with its leads and their workers", async () => {
  const retired: string[] = [];
  const deleted: string[] = [];
  const writes: string[] = [];
  const driver = {
    archiveSessionIfIdle: async (ref: SessionRef) => {
      writes.push(ref.sessionId);
    },
  };
  const workspaceOwner = createWorkspaceOwner({
    driver,
    initialize: async () => undefined,
    clearPendingAutoTitle: () => undefined,
    unpinSession: () => undefined,
    refreshState: async () => ({}),
    retireOwnedWorktree: (ref: SessionRef) => void retired.push(ref.sessionId),
    ownsTaskFolders: () => false,
    runClosingTurn: async () => undefined,
    beginClosingTurn: () => false,
    deleteScheduledTasksOfThreads: async (refs: readonly SessionRef[]) => {
      deleted.push(...refs.map((ref) => ref.sessionId));
    },
  } as unknown as Parameters<typeof createWorkspaceOwner>[0]);
  const f = fixture({
    workflow: workflowOptions,
    archiveIdleSession: async (ref) => {
      await workspaceOwner.archiveIdleSession(ref);
    },
  });
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
  expect(result.details.archived).toEqual(["child"]);
  expect(result.details.skipped).toEqual([]);
  const order = ["designer-1", "lead-1", "lead-2", "child"];
  expect(writes).toEqual(order);
  expect(retired).toEqual(order);
  expect([...deleted].sort()).toEqual([...order].sort());
});

test("a workflow child with no live leads is archived under the archiving mark", async () => {
  const marks: [string, boolean][] = [];
  const f = fixture({
    workflow: { leads: ["lead-3"], workerLinks: [], archived: ["lead-3"] },
    archiveIdleSession: async (ref) => {
      marks.push([ref.sessionId, f.archiving.has("ws:child")]);
    },
  });
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
  expect(result.details.archived).toEqual(["child"]);
  expect(marks).toEqual([["child", true]]);
  expect(f.archiving.size).toBe(0);
});

for (const [name, busy, title] of [
  ["a worker", "designer-1", "Designer: Add a page"],
  ["the last lead", "lead-2", "TASK-1.2 Second subtask"],
] as const) {
  test(`a workflow child with a busy thread in its tree is skipped whole (${name})`, async () => {
    const writes: string[] = [];
    const workspaceOwner = createWorkspaceOwner({
      driver: {
        archiveSessionIfIdle: async (ref: SessionRef) => {
          writes.push(ref.sessionId);
        },
      },
      initialize: async () => undefined,
      clearPendingAutoTitle: () => undefined,
      unpinSession: () => undefined,
      refreshState: async () => ({}),
      retireOwnedWorktree: () => undefined,
      ownsTaskFolders: () => false,
      runClosingTurn: async () => undefined,
      beginClosingTurn: () => false,
      deleteScheduledTasksOfThreads: async () => undefined,
    } as unknown as Parameters<typeof createWorkspaceOwner>[0]);
    const f = fixture({
      workflow: { ...workflowOptions, titles: { [busy]: title }, running: [busy] },
      archiveIdleSession: async (ref) => {
        await workspaceOwner.archiveIdleSession(ref);
      },
    });
    const result = await f.owner.archiveChildThreadsToolResult(parentRef, ["child"]);
    expect(result.details.archived).toEqual([]);
    expect(result.details.skipped).toEqual([
      {
        threadId: "child",
        reason: `Thread "${title}" under it is running or has queued messages; nothing was archived.`,
      },
    ]);
    expect(writes).toEqual([]);
  });
}

test("a workflow thread archives a subtask lead and nothing outside its tree", async () => {
  const f = fixture({
    workflow: {
      owner: "parent",
      leads: ["lead-1", "lead-2", "lead-3"],
      workerLinks: [
        { parent: "lead-1", child: "impl-1" },
        { parent: "impl-1", child: "helper-1" },
        { parent: "lead-2", child: "reviewer-2" },
      ],
      running: ["lead-3"],
    },
  });
  const result = await f.owner.archiveChildThreadsToolResult(parentRef, [
    "lead-1",
    "ws:reviewer-2",
    "lead-3",
    "child",
  ]);
  expect(result.details.archived).toEqual(["ws:lead-1", "ws:reviewer-2"]);
  expect(result.details.skipped).toEqual([
    {
      threadId: "lead-3",
      reason: "Child thread is running or has queued messages; it was not archived.",
    },
    { threadId: "child", reason: "Only threads under this thread can be archived." },
  ]);
  expect(f.archiveWrites).toEqual(
    ["helper-1", "impl-1", "lead-1", "reviewer-2"].map((sessionId) =>
      sessionKey({ workspaceId: "ws", sessionId }),
    ),
  );
  const { archive } = tools();
  expect(archive.description).toContain("with every thread under them");
  expect(
    (archive.promptGuidelines ?? []).some((line) =>
      line.includes("after the user explicitly asks"),
    ),
  ).toBe(true);
});

function tools() {
  const done = { content: [{ type: "text" as const, text: "ok" }], details: {} as never };
  const bridge = {
    muteNotifications: () => undefined,
    archiveTask: async () => undefined,
    standDownTask: async () => undefined,
    pullRequests: async () => undefined,
    createChildThread: async () => done,
    listThreads: async () => done,
    readThread: async () => done,
    sendMessageToThread: async () => done,
    archiveChildThreads: async () => done,
    stopChildThread: async () => done,
  } as unknown as OrchestrationRuntimeBridge;
  const all = createOrchestrationRuntimeTools(bridge);
  const named = (name: string) => all.find((tool) => tool.name === name)!;
  return { archive: named("archive_child_threads"), stop: named("stop_child_thread") };
}

test("the archive tool text says idle, not completed", () => {
  const { archive } = tools();
  const properties = (archive.parameters as { properties: Record<string, { description: string }> })
    .properties;
  const texts = [
    archive.label,
    archive.description,
    archive.promptSnippet ?? "",
    ...(archive.promptGuidelines ?? []),
    properties.thread_ids!.description,
  ];
  for (const text of texts) expect(text).not.toContain("completed");
  expect(archive.label).toContain("idle");
  expect(archive.description).toContain("idle");
  expect(
    (archive.promptGuidelines ?? []).some((line) =>
      line.includes("after the user explicitly asks"),
    ),
  ).toBe(true);
});

test("the stop tool says an idle child needs no stop before archiving", () => {
  const guidelines = tools().stop.promptGuidelines ?? [];
  expect(guidelines.some((line) => line.includes("only when a child's work must end now"))).toBe(
    true,
  );
  expect(
    guidelines.some((line) =>
      line.includes("An idle child needs no stop before archive_child_threads."),
    ),
  ).toBe(true);
  expect(guidelines.some((line) => line.includes("eligible"))).toBe(false);
});
