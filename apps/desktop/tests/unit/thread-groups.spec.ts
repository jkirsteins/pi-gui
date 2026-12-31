import { expect, test } from "@playwright/test";
import {
  type ChildThreadLink,
  createEmptyDesktopAppState,
  type DesktopAppState,
  type SessionRecord,
  type WorkspaceRecord,
  type WorktreeRecord,
} from "../../contracts/desktop-state";
import {
  buildThreadSidebarModel,
  ciSource,
  quietMark,
  flattenThreadTrees,
  folderActivity,
  rolledUpWorkers,
  runningSource,
  recencyHistoryExpansionKey,
  sessionThreadKey,
  threadIndicator,
  threadHistoryPreview,
  visibleThreadShortcutOrder,
  workspaceHistoryExpansionKey,
} from "../../contracts/thread-groups";
import { readOnlyEntryOf, taskLeadOf, taskThreadsOf } from "../../contracts/task-threads";
import type { ScheduledTaskRecord } from "../../contracts/scheduled-tasks";
import { quietMarkTitle } from "../../contracts/quiet-mark-title";
import { waitingThreadCount } from "../../electron/remote/phone-badge";

const now = new Date(2026, 8, 21, 15, 0, 0);
const nowMs = now.getTime();

function isoDaysAgo(days: number, hour = 12): string {
  return new Date(2026, 8, 21 - days, hour, 0, 0).toISOString();
}

function session(
  id: string,
  title: string,
  extra: Partial<SessionRecord> & { readonly updatedAt: string },
): SessionRecord {
  return {
    id,
    title,
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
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

function state(
  workspaces: readonly WorkspaceRecord[],
  extra: Partial<DesktopAppState> = {},
): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces,
    workspaceOrder: workspaces.filter((entry) => entry.kind === "primary").map((entry) => entry.id),
    ...extra,
  };
}

test("omits empty date buckets and mixed-folder threads share one recency list", () => {
  const model = buildThreadSidebarModel(
    state([
      workspace("alpha", "Alpha", [
        session("today", "Today thread", { updatedAt: isoDaysAgo(0) }),
        session("older", "Older thread", { updatedAt: isoDaysAgo(40) }),
      ]),
      workspace("beta", "Beta", [session("week", "Week thread", { updatedAt: isoDaysAgo(2) })]),
    ]),
    nowMs,
  );

  expect(model.folders.map((folder) => folder.name)).toEqual(["Alpha", "Beta"]);
  expect(model.recencySections.map((section) => section.bucket)).toEqual([
    "today",
    "last-7-days",
    "older",
  ]);
  expect(
    model.recencySections.find((section) => section.bucket === "last-30-days"),
  ).toBeUndefined();
  expect(model.recencySections[0]?.threads.map((thread) => thread.session.title)).toEqual([
    "Today thread",
  ]);
  expect(model.recencySections[1]?.threads[0]?.contextLabel).toBe("Beta");
  expect(model.recencyOrder.map((thread) => thread.session.title)).toEqual([
    "Today thread",
    "Week thread",
    "Older thread",
  ]);
});

test("keeps pins out of date buckets even when the pin is the latest send", () => {
  const pinned = session("pin", "Pinned recent", {
    updatedAt: isoDaysAgo(8),
    lastInteractedAt: isoDaysAgo(0, 16),
    pinnedAt: isoDaysAgo(1),
  });
  const today = session("today", "Unpinned today", {
    updatedAt: isoDaysAgo(0, 10),
    lastInteractedAt: isoDaysAgo(0, 10),
  });
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", [pinned, today])]),
    nowMs,
  );

  expect(model.pinnedThreads.map((thread) => thread.session.title)).toEqual(["Pinned recent"]);
  expect(model.recencySections.map((section) => section.bucket)).toEqual(["today"]);
  expect(model.recencySections[0]?.threads.map((thread) => thread.session.title)).toEqual([
    "Unpinned today",
  ]);
  expect(model.recencyOrder.map((thread) => thread.session.title)).toEqual([
    "Pinned recent",
    "Unpinned today",
  ]);
  expect(sessionThreadKey(model.recencyOrder[0]!)).toBe("alpha:pin");
});

test("puts a newer unpinned send ahead of an older pin in recencyOrder", () => {
  const pinned = session("pin", "Older pin", {
    updatedAt: isoDaysAgo(8),
    lastInteractedAt: isoDaysAgo(2),
    pinnedAt: isoDaysAgo(1),
  });
  const sent = session("send", "Newer send", {
    updatedAt: isoDaysAgo(0, 16),
    lastInteractedAt: isoDaysAgo(0, 16),
  });
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", [pinned, sent])]),
    nowMs,
  );

  expect(model.pinnedThreads.map((thread) => thread.session.title)).toEqual(["Older pin"]);
  expect(model.recencySections[0]?.threads.map((thread) => thread.session.title)).toEqual([
    "Newer send",
  ]);
  expect(model.recencyOrder.map((thread) => thread.session.title)).toEqual([
    "Newer send",
    "Older pin",
  ]);
});

test("excludes archived threads from recencyOrder and date buckets", () => {
  const model = buildThreadSidebarModel(
    state([
      workspace("alpha", "Alpha", [
        session("live", "Live", { updatedAt: isoDaysAgo(0) }),
        session("archived", "Archived", {
          updatedAt: isoDaysAgo(0, 18),
          archivedAt: isoDaysAgo(0, 18),
        }),
      ]),
    ]),
    nowMs,
  );

  expect(model.archivedThreads.map((thread) => thread.session.title)).toEqual(["Archived"]);
  expect(model.recencyOrder.map((thread) => thread.session.title)).toEqual(["Live"]);
  expect(model.recencySections[0]?.threads.map((thread) => thread.session.title)).toEqual(["Live"]);
});

test("does not let a newer lastViewedAt steal recency from lastInteractedAt", () => {
  const staleOpen = session("stale", "Stale open", {
    updatedAt: isoDaysAgo(3),
    lastInteractedAt: isoDaysAgo(3),
    lastViewedAt: isoDaysAgo(0, 18),
  });
  const recentSend = session("send", "Recent send", {
    updatedAt: isoDaysAgo(0, 8),
    lastInteractedAt: isoDaysAgo(0, 8),
    lastViewedAt: isoDaysAgo(10),
  });
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", [staleOpen, recentSend])]),
    nowMs,
  );

  expect(model.recencyOrder.map((thread) => thread.session.title)).toEqual([
    "Recent send",
    "Stale open",
  ]);
  expect(model.recencySections.map((section) => section.bucket)).toEqual(["today", "last-7-days"]);
});

test("labels worktree sessions with folder context", () => {
  const root = workspace("root", "Repo", [
    session("local", "Local thread", { updatedAt: isoDaysAgo(0) }),
  ]);
  const worktreeWorkspace = workspace(
    "wt",
    "feature",
    [session("wt-thread", "Worktree thread", { updatedAt: isoDaysAgo(0, 11) })],
    { kind: "worktree", rootWorkspaceId: "root", branchName: "feature" },
  );
  const worktree: WorktreeRecord = {
    id: "wt-record",
    rootWorkspaceId: "root",
    linkedWorkspaceId: "wt",
    name: "feature",
    path: "/tmp/feature",
    status: "ready",
    branchName: "feature",
    updatedAt: isoDaysAgo(0),
  };
  const model = buildThreadSidebarModel(
    state([root, worktreeWorkspace], { worktreesByWorkspace: { root: [worktree] } }),
    nowMs,
  );

  const worktreeEntry = model.recencyOrder.find((thread) => thread.session.id === "wt-thread");
  expect(worktreeEntry?.contextLabel).toBe("Repo / feature");
  expect(worktreeEntry?.environment.kind).toBe("worktree");
  expect(worktreeEntry?.folderId).toBe("root");
  expect(
    model.workspaceGroups
      .find((group) => group.workspace.id === "root")
      ?.threads.map((thread) => thread.session.title),
  ).toEqual(["Local thread", "Worktree thread"]);
});

test("sorts a workspace folder by last user message, not catalog updatedAt", () => {
  const opened = session("opened", "Opened recently", {
    updatedAt: isoDaysAgo(0, 18),
    lastInteractedAt: isoDaysAgo(3),
  });
  const sent = session("sent", "Sent earlier today", {
    updatedAt: isoDaysAgo(4),
    lastInteractedAt: isoDaysAgo(0, 9),
  });
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", [opened, sent])]),
    nowMs,
  );

  expect(model.workspaceGroups[0]?.threads.map((thread) => thread.session.title)).toEqual([
    "Sent earlier today",
    "Opened recently",
  ]);
});

test("numbers shortcut slots pinned first, then visible rows", () => {
  const olderPin = session("pin", "Older pin", {
    updatedAt: isoDaysAgo(8),
    lastInteractedAt: isoDaysAgo(2),
    pinnedAt: isoDaysAgo(1),
  });
  const newerSend = session("send", "Newer send", {
    updatedAt: isoDaysAgo(0, 16),
    lastInteractedAt: isoDaysAgo(0, 16),
  });
  const hidden = Array.from({ length: 5 }, (_, index) =>
    session(`extra-${index}`, `Extra ${index}`, {
      updatedAt: isoDaysAgo(0, 10 - index),
      lastInteractedAt: isoDaysAgo(0, 10 - index),
    }),
  );
  const week = session("week", "Week thread", {
    updatedAt: isoDaysAgo(3),
    lastInteractedAt: isoDaysAgo(3),
  });
  const archived = session("archived", "Archived", {
    updatedAt: isoDaysAgo(0, 18),
    lastInteractedAt: isoDaysAgo(0, 18),
    archivedAt: isoDaysAgo(0, 18),
  });
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", [olderPin, newerSend, ...hidden, week, archived])], {
      pinnedSessionOrder: ["alpha:pin"],
    }),
    nowMs,
  );

  expect(model.recencyOrder[0]?.session.title).toBe("Newer send");
  expect(
    visibleThreadShortcutOrder({ grouping: "time", model, expandedThreadKeys: new Set() }).map(
      (thread) => thread.session.title,
    ),
  ).toEqual(["Older pin", "Newer send", "Extra 0", "Extra 1", "Extra 2", "Extra 3", "Week thread"]);
  expect(
    visibleThreadShortcutOrder({
      grouping: "time",
      model,
      expandedHistory: new Set([recencyHistoryExpansionKey("today")]),
      expandedThreadKeys: new Set(),
    }).map((thread) => thread.session.title),
  ).toEqual([
    "Older pin",
    "Newer send",
    "Extra 0",
    "Extra 1",
    "Extra 2",
    "Extra 3",
    "Extra 4",
    "Week thread",
  ]);
  expect(
    visibleThreadShortcutOrder({
      grouping: "time",
      model,
      archivedOpen: true,
      expandedThreadKeys: new Set(),
    }).at(-1)?.session.title,
  ).toBe("Archived");
});

test("numbers workspace rows after pins, skipping collapsed overflow", () => {
  const pin = session("pin", "Pinned", {
    updatedAt: isoDaysAgo(1),
    lastInteractedAt: isoDaysAgo(1),
    pinnedAt: isoDaysAgo(0),
  });
  const alphaThreads = Array.from({ length: 6 }, (_, index) =>
    session(`a-${index}`, `Alpha ${index}`, {
      updatedAt: isoDaysAgo(0, 12 - index),
      lastInteractedAt: isoDaysAgo(0, 12 - index),
    }),
  );
  const beta = session("b", "Beta thread", {
    updatedAt: isoDaysAgo(0, 8),
    lastInteractedAt: isoDaysAgo(0, 8),
  });
  const model = buildThreadSidebarModel(
    state(
      [workspace("alpha", "Alpha", [pin, ...alphaThreads]), workspace("beta", "Beta", [beta])],
      { pinnedSessionOrder: ["alpha:pin"] },
    ),
    nowMs,
  );

  expect(
    visibleThreadShortcutOrder({ grouping: "workspace", model, expandedThreadKeys: new Set() }).map(
      (thread) => thread.session.title,
    ),
  ).toEqual(["Pinned", "Alpha 0", "Alpha 1", "Alpha 2", "Alpha 3", "Alpha 4", "Beta thread"]);
  expect(
    visibleThreadShortcutOrder({
      grouping: "workspace",
      model,
      expandedHistory: new Set([workspaceHistoryExpansionKey("alpha")]),
      expandedThreadKeys: new Set(),
    }).map((thread) => thread.session.title),
  ).toEqual([
    "Pinned",
    "Alpha 0",
    "Alpha 1",
    "Alpha 2",
    "Alpha 3",
    "Alpha 4",
    "Alpha 5",
    "Beta thread",
  ]);
});

test("numbers workspace rows only for folders that are open", () => {
  const alpha = session("a", "Alpha thread", {
    updatedAt: isoDaysAgo(0, 12),
    lastInteractedAt: isoDaysAgo(0, 12),
  });
  const beta = session("b", "Beta thread", {
    updatedAt: isoDaysAgo(0, 8),
    lastInteractedAt: isoDaysAgo(0, 8),
  });
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", [alpha]), workspace("beta", "Beta", [beta])]),
    nowMs,
  );

  expect(
    visibleThreadShortcutOrder({
      grouping: "workspace",
      model,
      collapsedWorkspaceIds: ["alpha"],
      expandedThreadKeys: new Set(),
    }).map((thread) => thread.session.title),
  ).toEqual(["Beta thread"]);
  // Time buckets have no folders to fold, so every row stays numbered.
  expect(
    visibleThreadShortcutOrder({
      grouping: "time",
      model,
      collapsedWorkspaceIds: ["alpha"],
      expandedThreadKeys: new Set(),
    }).map((thread) => thread.session.title),
  ).toEqual(["Alpha thread", "Beta thread"]);
});

test("numbers visible rows in order when nothing is pinned", () => {
  const model = buildThreadSidebarModel(
    state([
      workspace("alpha", "Alpha", [
        session("today", "Today thread", { updatedAt: isoDaysAgo(0) }),
        session("older", "Older thread", { updatedAt: isoDaysAgo(40) }),
      ]),
    ]),
    nowMs,
  );

  expect(
    visibleThreadShortcutOrder({ grouping: "time", model, expandedThreadKeys: new Set() }).map(
      (thread) => thread.session.title,
    ),
  ).toEqual(["Today thread", "Older thread"]);
});

test("caps a history list at five until it is expanded", () => {
  const threads = ["1", "2", "3", "4", "5", "6"];
  expect(threadHistoryPreview(threads, false)).toEqual({
    visible: ["1", "2", "3", "4", "5"],
    overflow: true,
  });
  expect(threadHistoryPreview(threads, true).visible).toEqual(threads);
  expect(threadHistoryPreview(threads.slice(0, 5), false).overflow).toBe(false);
});

function link(
  id: string,
  parentId: string,
  childId: string,
  parentWorkspaceId = "ws",
  childWorkspaceId = "ws",
): ChildThreadLink {
  return {
    id,
    parentWorkspaceId,
    parentSessionId: parentId,
    childWorkspaceId,
    childSessionId: childId,
    title: childId,
    status: "complete",
  };
}

test("nests children under their parent, even from another workspace, in the parent's bucket", () => {
  const model = buildThreadSidebarModel(
    state(
      [
        workspace("ws", "Main", [
          session("parent", "Main task", { updatedAt: isoDaysAgo(2) }),
          session("unrelated", "Other task", { updatedAt: isoDaysAgo(0) }),
        ]),
        workspace("other", "Child folder", [
          session("child", "Worker", { updatedAt: isoDaysAgo(0) }),
        ]),
      ],
      { childThreadLinks: [link("child-record", "parent", "child", "ws", "other")] },
    ),
    nowMs,
  );
  expect(model.recencySections.map((section) => section.bucket)).toEqual(["today", "last-7-days"]);
  expect(model.recencySections[0]!.threads.map(sessionThreadKey)).toEqual(["ws:unrelated"]);
  const parent = model.recencySections[1]!.threads[0]!;
  expect(parent.session.id).toBe("parent");
  expect(parent.children?.map(sessionThreadKey)).toEqual(["other:child"]);
  expect(parent.children?.[0]?.parentKey).toBe("ws:parent");
  expect(model.workspaceGroups[1]?.threads).toEqual([]);
  expect(
    visibleThreadShortcutOrder({
      grouping: "time",
      model,
      expandedThreadKeys: new Set(["ws:parent"]),
    }).map(sessionThreadKey),
  ).toEqual(["ws:unrelated", "ws:parent", "other:child"]);
  expect(
    visibleThreadShortcutOrder({
      grouping: "time",
      model,
      expandedThreadKeys: new Set(),
    }).map(sessionThreadKey),
  ).toEqual(["ws:unrelated", "ws:parent"]);
});

test("pinned, archived and orphaned children stay reachable as their own rows", () => {
  const model = buildThreadSidebarModel(
    state(
      [
        workspace("ws", "Main", [
          session("parent", "Main task", { updatedAt: isoDaysAgo(3) }),
          session("nested", "Nested", { updatedAt: isoDaysAgo(0) }),
          session("pin", "Pinned child", { updatedAt: isoDaysAgo(0), pinnedAt: isoDaysAgo(0) }),
          session("archive", "Archived child", {
            updatedAt: isoDaysAgo(0),
            archivedAt: isoDaysAgo(0),
          }),
          session("orphan", "Orphan", { updatedAt: isoDaysAgo(0) }),
        ]),
      ],
      {
        childThreadLinks: [
          link("n", "parent", "nested"),
          link("p", "parent", "pin"),
          link("a", "parent", "archive"),
          link("o", "missing", "orphan"),
        ],
      },
    ),
    nowMs,
  );
  expect(model.pinnedThreads.map((thread) => thread.session.id)).toEqual(["pin"]);
  expect(model.archivedThreads.map((thread) => thread.session.id)).toEqual(["archive"]);
  const visible = visibleThreadShortcutOrder({
    grouping: "time",
    model,
    archivedOpen: true,
    expandedThreadKeys: new Set(["ws:parent"]),
  });
  expect(new Set(visible.map(sessionThreadKey)).size).toBe(5);
  expect(visible).toHaveLength(5);
  expect(
    model.recencyOrder.find((t) => t.session.id === "parent")?.children?.map((t) => t.session.id),
  ).toEqual(["nested"]);
});

test("children follow a pinned parent into the pinned section", () => {
  const model = buildThreadSidebarModel(
    state(
      [
        workspace("ws", "Main", [
          session("parent", "Main task", { updatedAt: isoDaysAgo(3), pinnedAt: isoDaysAgo(1) }),
          session("child", "Worker", { updatedAt: isoDaysAgo(0) }),
        ]),
      ],
      { childThreadLinks: [link("c", "parent", "child")] },
    ),
    nowMs,
  );
  expect(model.pinnedThreads[0]?.children?.map(sessionThreadKey)).toEqual(["ws:child"]);
  expect(model.recencySections).toEqual([]);
});

test("malformed cycles cannot hide sessions or loop during hierarchy traversal", () => {
  const model = buildThreadSidebarModel(
    state(
      [
        workspace(
          "ws",
          "Main",
          ["a", "b", "c"].map((id) => session(id, id, { updatedAt: isoDaysAgo(0) })),
        ),
      ],
      { childThreadLinks: [link("a", "b", "a"), link("b", "c", "b"), link("c", "a", "c")] },
    ),
    nowMs,
  );
  const visible = flattenThreadTrees(model.recencySections.flatMap((section) => section.threads));
  expect(new Set(visible.map(sessionThreadKey)).size).toBe(3);
  expect(visible).toHaveLength(3);
});

test("a thread with an open question is marked as waiting, ahead of running", () => {
  const model = buildThreadSidebarModel(
    state(
      [
        workspace("alpha", "Alpha", [
          session("asking", "Asking thread", { updatedAt: isoDaysAgo(0), status: "running" }),
          session("busy", "Busy thread", { updatedAt: isoDaysAgo(0), status: "running" }),
          session("new", "New thread", { updatedAt: isoDaysAgo(0), hasUnseenUpdate: true }),
        ]),
      ],
      {
        sessionExtensionUiBySession: {
          "alpha:asking": {
            statuses: [],
            widgets: [],
            notices: [],
            pendingDialogs: [
              { kind: "select", requestId: "q", title: "Which way?", options: ["One", "Two"] },
            ],
          },
          "alpha:busy": { statuses: [], widgets: [], notices: [], pendingDialogs: [] },
        },
      },
    ),
    nowMs,
  );

  const indicators = Object.fromEntries(
    model.recencyOrder.map((thread) => [thread.session.id, threadIndicator(thread)]),
  );
  expect(indicators).toEqual({ asking: "waiting", busy: "running", new: "unseen" });
});

function indicatorsFor(
  sessions: readonly SessionRecord[],
  links: readonly ChildThreadLink[],
  askingIds: readonly string[] = [],
): Record<string, string> {
  const model = buildThreadSidebarModel(
    state([workspace("ws", "Main", sessions)], {
      childThreadLinks: links,
      sessionExtensionUiBySession: Object.fromEntries(
        askingIds.map((id) => [
          `ws:${id}`,
          {
            statuses: [],
            widgets: [],
            notices: [],
            pendingDialogs: [{ kind: "select", requestId: "q", title: "Which?", options: ["A"] }],
          },
        ]),
      ),
    }),
    nowMs,
  );
  return Object.fromEntries(
    model.recencyOrder.map((thread) => [thread.session.id, threadIndicator(thread)]),
  );
}

test("idle parent shows running while a child runs", () => {
  const indicators = indicatorsFor(
    [
      session("parent", "Parent", { updatedAt: isoDaysAgo(0) }),
      session("idle", "Idle child", { updatedAt: isoDaysAgo(0) }),
      session("busy", "Busy child", { updatedAt: isoDaysAgo(0), status: "running" }),
    ],
    [link("a", "parent", "idle"), link("b", "parent", "busy")],
  );
  expect(indicators).toEqual({ parent: "running", idle: "none", busy: "running" });
});

test("running grandchild rolls up to every ancestor", () => {
  const indicators = indicatorsFor(
    [
      session("parent", "Parent", { updatedAt: isoDaysAgo(0) }),
      session("mid", "Middle", { updatedAt: isoDaysAgo(0) }),
      session("leaf", "Leaf", { updatedAt: isoDaysAgo(0), status: "running" }),
    ],
    [link("a", "parent", "mid"), link("b", "mid", "leaf")],
  );
  expect(indicators.parent).toBe("running");
  expect(indicators.mid).toBe("running");
  expect(indicators.leaf).toBe("running");
});

test("archived or pinned children do not roll up", () => {
  const indicators = indicatorsFor(
    [
      session("parent", "Parent", { updatedAt: isoDaysAgo(0) }),
      session("pin", "Pinned", {
        updatedAt: isoDaysAgo(0),
        status: "running",
        pinnedAt: isoDaysAgo(0),
      }),
      session("arch", "Archived", {
        updatedAt: isoDaysAgo(0),
        status: "running",
        archivedAt: isoDaysAgo(0),
      }),
    ],
    [link("a", "parent", "pin"), link("b", "parent", "arch")],
  );
  expect(indicators.parent).toBe("none");
});

test("status mark priority with nested threads", () => {
  const cases: ReadonlyArray<{
    parent: Partial<SessionRecord>;
    child: Partial<SessionRecord>;
    childAsks?: boolean;
    expected: string;
  }> = [
    { parent: { status: "running" }, child: { status: "running" }, expected: "running" },
    { parent: { status: "running" }, child: {}, childAsks: true, expected: "waiting" },
    { parent: { status: "failed" }, child: { status: "running" }, expected: "running" },
    { parent: { hasUnseenUpdate: true }, child: { status: "running" }, expected: "running" },
    { parent: {}, child: { status: "failed" }, expected: "none" },
    { parent: {}, child: { hasUnseenUpdate: true }, expected: "none" },
  ];
  const actual = cases.map(({ parent, child, childAsks }) => {
    const indicators = indicatorsFor(
      [
        session("parent", "Parent", { updatedAt: isoDaysAgo(0), ...parent }),
        session("child", "Child", { updatedAt: isoDaysAgo(0), ...child }),
      ],
      [link("a", "parent", "child")],
      childAsks ? ["child"] : [],
    );
    return indicators.parent;
  });
  expect(actual).toEqual(cases.map((entry) => entry.expected));
});

test("a stalled task shows above running work", () => {
  const stalled: Partial<SessionRecord> = { stalled: true };
  const cases: ReadonlyArray<{
    title?: string;
    parent: Partial<SessionRecord>;
    child?: Partial<SessionRecord>;
    asks?: boolean;
    expected: string;
  }> = [
    { parent: { ...stalled, status: "running" }, expected: "stalled" },
    { parent: {}, child: stalled, expected: "stalled" },
    { parent: { status: "running" }, child: stalled, expected: "stalled" },
    { parent: stalled, asks: true, expected: "waiting" },
    { parent: { ...stalled, pause: { state: "paused" } }, expected: "user-paused" },
    { title: "[Done] Ship it", parent: stalled, expected: "none" },
  ];
  const actual = cases.map(({ title, parent, child, asks }) => {
    const indicators = indicatorsFor(
      [
        session("parent", title ?? "Parent", { updatedAt: isoDaysAgo(0), ...parent }),
        ...(child ? [session("child", "Child", { updatedAt: isoDaysAgo(0), ...child })] : []),
      ],
      child ? [link("a", "parent", "child")] : [],
      asks ? ["parent"] : [],
    );
    return indicators.parent;
  });
  expect(actual).toEqual(cases.map((entry) => entry.expected));
});

test("nested turn-gate waits mark the parent", () => {
  const slot: Partial<SessionRecord> = { turnWait: "slot" };
  const load: Partial<SessionRecord> = { turnWait: "load" };
  const cases: ReadonlyArray<{
    title?: string;
    parent: Partial<SessionRecord>;
    children: ReadonlyArray<Partial<SessionRecord>>;
    asks?: boolean;
    grandchild?: boolean;
    expected: string;
  }> = [
    { parent: {}, children: [slot], expected: "slot" },
    { parent: {}, children: [load], expected: "paused" },
    { parent: {}, children: [slot, load], expected: "paused" },
    { parent: {}, children: [{}], grandchild: true, expected: "slot" },
    { parent: { status: "running" }, children: [slot], expected: "running" },
    { parent: {}, children: [slot, { status: "running" }], expected: "running" },
    { parent: {}, children: [slot, {}], asks: true, expected: "waiting" },
    { parent: slot, children: [load], expected: "slot" },
    { title: "[Ready] Parent", parent: {}, children: [slot], expected: "ready" },
    { parent: { status: "failed" }, children: [slot], expected: "slot" },
    { parent: { hasUnseenUpdate: true }, children: [slot], expected: "slot" },
  ];
  const actual = cases.map(({ title, parent, children, asks, grandchild }) => {
    const sessions = [
      session("parent", title ?? "Parent", { updatedAt: isoDaysAgo(0), ...parent }),
      ...children.map((child, index) =>
        session(`child${index}`, `Child ${index}`, { updatedAt: isoDaysAgo(0), ...child }),
      ),
      ...(grandchild ? [session("grand", "Grand", { updatedAt: isoDaysAgo(0), ...slot })] : []),
    ];
    const links = [
      ...children.map((_, index) => link(`a${index}`, "parent", `child${index}`)),
      ...(grandchild ? [link("g", "child0", "grand")] : []),
    ];
    const indicators = indicatorsFor(sessions, links, asks ? [`child${children.length - 1}`] : []);
    if (grandchild) expect(indicators.child0).toBe("slot");
    return indicators.parent;
  });
  expect(actual).toEqual(cases.map((entry) => entry.expected));
});

test("ci mark priority", () => {
  const ci = "[CI] Ship it";
  const cases: ReadonlyArray<{
    title?: string;
    parent: Partial<SessionRecord>;
    child?: { title?: string; extra?: Partial<SessionRecord>; asks?: boolean };
    other?: Partial<SessionRecord>;
    expected: string;
  }> = [
    { title: ci, parent: {}, expected: "ci" },
    { title: ci, parent: { status: "running" }, expected: "running" },
    { title: ci, parent: {}, child: { extra: { status: "running" } }, expected: "running" },
    { title: ci, parent: {}, child: { asks: true }, expected: "waiting" },
    { title: ci, parent: {}, child: { extra: { turnWait: "slot" } }, expected: "slot" },
    { title: ci, parent: { turnWait: "slot" }, expected: "slot" },
    { title: ci, parent: { pause: { state: "paused" } }, expected: "user-paused" },
    { title: ci, parent: { pause: { state: "pausing" } }, expected: "pausing" },
    { title: ci, parent: { status: "failed" }, expected: "ci" },
    { title: ci, parent: { hasUnseenUpdate: true }, expected: "ci" },
    { title: "Epic", parent: {}, child: { title: ci }, expected: "ci" },
    {
      title: "Epic",
      parent: {},
      child: { title: ci },
      other: { status: "running" },
      expected: "running",
    },
    { title: "[Ready] Ship it", parent: {}, child: { title: "[CI] Fix it" }, expected: "ready" },
    { title: "[Merge] Ship it", parent: {}, expected: "none" },
  ];
  const results = cases.map(({ title, parent, child, other }) => {
    const sessions = [
      session("parent", title ?? "Parent", { updatedAt: isoDaysAgo(0), ...(parent as object) }),
      ...(child
        ? [
            session("child", child.title ?? "Child", {
              updatedAt: isoDaysAgo(0),
              ...child.extra,
            }),
          ]
        : []),
      ...(other ? [session("other", "Other", { updatedAt: isoDaysAgo(0), ...other })] : []),
    ];
    const links = [
      ...(child ? [link("a", "parent", "child")] : []),
      ...(other ? [link("b", "parent", "other")] : []),
    ];
    const askingIds = child?.asks ? ["child"] : [];
    const model = buildThreadSidebarModel(
      state([workspace("ws", "Main", sessions)], {
        childThreadLinks: links,
        sessionExtensionUiBySession: Object.fromEntries(
          askingIds.map((id) => [
            `ws:${id}`,
            {
              statuses: [],
              widgets: [],
              notices: [],
              pendingDialogs: [{ kind: "select", requestId: "q", title: "Which?", options: ["A"] }],
            },
          ]),
        ),
      }),
      nowMs,
    );
    const thread = model.recencyOrder.find((entry) => entry.session.id === "parent");
    if (!thread) throw new Error("parent missing");
    return { indicator: threadIndicator(thread), source: ciSource(thread) };
  });
  expect(results.map((entry) => entry.indicator)).toEqual(cases.map((entry) => entry.expected));
  expect(results[0]?.source).toBe("own");
  expect(results[10]?.source).toBe("rolled-up");
  expect(results[1]?.source).toBeUndefined();
  expect(results[13]?.source).toBeUndefined();
});

test("ready mark priority", () => {
  const cases: ReadonlyArray<{
    parent: Partial<SessionRecord>;
    child?: Partial<SessionRecord>;
    childAsks?: boolean;
    expected: string;
  }> = [
    { parent: {}, expected: "ready" },
    { parent: {}, child: { status: "running" }, expected: "ready" },
    { parent: { status: "running" }, expected: "running" },
    { parent: {}, child: {}, childAsks: true, expected: "waiting" },
    { parent: { status: "failed" }, expected: "ready" },
    { parent: { hasUnseenUpdate: true }, expected: "ready" },
  ];
  const actual = cases.map(({ parent, child, childAsks }) => {
    const indicators = indicatorsFor(
      [
        session("parent", "[Ready] Parent", { updatedAt: isoDaysAgo(0), ...parent }),
        ...(child ? [session("child", "Child", { updatedAt: isoDaysAgo(0), ...child })] : []),
      ],
      child ? [link("a", "parent", "child")] : [],
      childAsks ? ["child"] : [],
    );
    return indicators.parent;
  });
  expect(actual).toEqual(cases.map((entry) => entry.expected));
  expect(
    indicatorsFor([session("parent", "[Monitor] Parent", { updatedAt: isoDaysAgo(0) })], []),
  ).toEqual({
    parent: "none",
  });
});

test("a finished task's row is never marked waiting", () => {
  const indicators = indicatorsFor(
    [
      session("done", "[Done] Ship it", { updatedAt: isoDaysAgo(0) }),
      session("closed", "[Closed] Drop it", { updatedAt: isoDaysAgo(0) }),
      session("closedUnseen", "[Closed] Drop it too", {
        updatedAt: isoDaysAgo(0),
        hasUnseenUpdate: true,
      }),
      session("doneParent", "[Done] Parent", { updatedAt: isoDaysAgo(0) }),
      session("child", "Child", { updatedAt: isoDaysAgo(0) }),
      session("merged", "[Merged] Land it", { updatedAt: isoDaysAgo(0) }),
      session("mergedParent", "[Merged] Parent", { updatedAt: isoDaysAgo(0) }),
      session("mergedChild", "Child of merged", { updatedAt: isoDaysAgo(0) }),
      session("monitor", "[Monitor] Watch it", { updatedAt: isoDaysAgo(0) }),
    ],
    [link("a", "doneParent", "child"), link("b", "mergedParent", "mergedChild")],
    ["done", "closed", "closedUnseen", "child", "merged", "mergedChild", "monitor"],
  );
  expect([
    indicators.done,
    indicators.closed,
    indicators.closedUnseen,
    indicators.doneParent,
    indicators.merged,
    indicators.mergedParent,
    indicators.monitor,
  ]).toEqual(["none", "none", "unseen", "none", "none", "none", "waiting"]);
});

test("the shortcut order skips threads a newer run pushes out of the preview", () => {
  const threads = Array.from({ length: 5 }, (_, index) =>
    session(`t-${index}`, `Thread ${index}`, {
      updatedAt: isoDaysAgo(0, 12 - index),
      lastInteractedAt: isoDaysAgo(0, 12 - index),
    }),
  );
  const run = {
    id: "run-newest-000000",
    workspaceId: "alpha",
    folderPath: "/tmp/Alpha",
    scriptId: "root:x",
    scriptName: "x",
    argv: ["npm", "run", "x"],
    startedAt: isoDaysAgo(0, 14),
    endedAt: isoDaysAgo(0, 14),
    state: "succeeded" as const,
    exitCode: 0,
  };
  const model = buildThreadSidebarModel(
    state([workspace("alpha", "Alpha", threads)], { scriptRuns: [run] }),
    nowMs,
  );
  expect(
    visibleThreadShortcutOrder({ grouping: "workspace", model, expandedThreadKeys: new Set() }).map(
      (thread) => thread.session.title,
    ),
  ).toEqual(["Thread 0", "Thread 1", "Thread 2", "Thread 3"]);
});

test("folder activity counts waiting and running threads", () => {
  const activityFor = (
    sessions: readonly SessionRecord[],
    links: readonly ChildThreadLink[],
    askingIds: readonly string[],
  ) => {
    const model = buildThreadSidebarModel(
      state([workspace("ws", "Main", sessions)], {
        childThreadLinks: links,
        sessionExtensionUiBySession: Object.fromEntries(
          askingIds.map((id) => [
            `ws:${id}`,
            {
              statuses: [],
              widgets: [],
              notices: [],
              pendingDialogs: [{ kind: "select", requestId: "q", title: "Which?", options: ["A"] }],
            },
          ]),
        ),
      }),
      nowMs,
    );
    return folderActivity(model.workspaceGroups[0]!.threads);
  };
  const updatedAt = isoDaysAgo(0);

  expect(
    activityFor(
      [
        session("asker", "Asker", { updatedAt }),
        session("runner", "Runner", { updatedAt, status: "running" }),
        session("lead", "Lead", { updatedAt }),
        session("worker", "Worker", { updatedAt, status: "running" }),
        session("done", "[Done] Ship it", { updatedAt }),
        session("failed", "Failed", { updatedAt, status: "failed" }),
        session("unseen", "Unseen", { updatedAt, hasUnseenUpdate: true }),
        session("ready", "[Ready] Land it", { updatedAt }),
        session("idle", "Idle", { updatedAt }),
      ],
      [link("l", "lead", "worker")],
      ["asker", "done"],
    ),
  ).toEqual({ waiting: true, running: true, count: 3 });

  expect(activityFor([session("idle", "Idle", { updatedAt })], [], [])).toEqual({
    waiting: false,
    running: false,
    count: 0,
  });
  expect(activityFor([session("asker", "Asker", { updatedAt })], [], ["asker"])).toEqual({
    waiting: true,
    running: false,
    count: 1,
  });
});

test("a changed quick answer is not served from the cached row", () => {
  const workspaces = [
    workspace("ws", "Main", [session("lead", "Lead", { updatedAt: isoDaysAgo(0) })]),
  ];
  const snapshot = (requestId: string) =>
    state(workspaces, {
      sessionExtensionUiBySession: {
        "ws:lead": {
          statuses: [],
          widgets: [],
          notices: [],
          pendingDialogs: [
            {
              kind: "select",
              title: "Merge it?",
              options: ["Merge", "Not yet"],
              quickAnswer: true,
              requestId,
            },
          ],
        },
      },
    });
  const old = buildThreadSidebarModel(snapshot("old"), nowMs);
  const next = buildThreadSidebarModel(snapshot("replacement"), nowMs, old);
  expect(next.recencyOrder[0]?.session).toBe(old.recencyOrder[0]?.session);
  expect(next.recencyOrder[0]?.awaitingAnswer).toBe(true);
  expect(next.recencyOrder[0]?.quickAnswer?.requestId).toBe("replacement");
});

test("a task lead rolls up its hidden workers", () => {
  const cases: ReadonlyArray<{
    implementer: Partial<SessionRecord>;
    helper: Partial<SessionRecord>;
    asks?: boolean;
    expected: string;
  }> = [
    { implementer: { status: "running" }, helper: {}, expected: "running" },
    { implementer: {}, helper: {}, asks: true, expected: "waiting" },
    { implementer: {}, helper: { turnWait: "slot" }, expected: "slot" },
    {
      implementer: { status: "running", archivedAt: isoDaysAgo(0) },
      helper: {},
      expected: "none",
    },
    {
      implementer: { status: "running", pinnedAt: isoDaysAgo(0) },
      helper: {},
      expected: "running",
    },
    { implementer: {}, helper: {}, expected: "none" },
  ];
  for (const { implementer, helper, asks, expected } of cases) {
    const model = buildThreadSidebarModel(
      state(
        [
          workspace(
            "ws",
            "Task",
            [
              session("lead", "Lead", { updatedAt: isoDaysAgo(0) }),
              session("impl", "Implementer", { updatedAt: isoDaysAgo(0), ...implementer }),
              session("help", "Helper", { updatedAt: isoDaysAgo(0), ...helper }),
            ],
            { kind: "worktree", usesOpenSpec: true },
          ),
        ],
        {
          childThreadLinks: [
            { ...link("a", "lead", "impl"), role: "implementer" },
            link("b", "lead", "help"),
          ],
          sessionExtensionUiBySession: asks
            ? {
                "ws:help": {
                  statuses: [],
                  widgets: [],
                  notices: [],
                  pendingDialogs: [
                    { kind: "select", requestId: "q", title: "Which?", options: ["A"] },
                  ],
                },
              }
            : {},
        },
      ),
      nowMs,
    );
    const lead = model.workspaceGroups[0]!.threads.find((entry) => entry.session.id === "lead")!;
    expect(threadIndicator(lead)).toBe(expected);
    const rows = flattenThreadTrees(
      model.workspaceGroups[0]!.threads,
      new Set([sessionThreadKey(lead)]),
    );
    expect(rows.map((entry) => entry.session.id)).toEqual(["lead"]);
    expect(model.workspaceGroups[0]!.threads.map((entry) => entry.session.id)).toEqual(["lead"]);
  }
});

test("the running source is own or rolled up", () => {
  const entriesFor = (
    sessions: readonly SessionRecord[],
    links: readonly ChildThreadLink[],
    askingIds: readonly string[] = [],
  ) => {
    const model = buildThreadSidebarModel(
      state([workspace("ws", "Main", sessions)], {
        childThreadLinks: links,
        sessionExtensionUiBySession: Object.fromEntries(
          askingIds.map((id) => [
            `ws:${id}`,
            {
              statuses: [],
              widgets: [],
              notices: [],
              pendingDialogs: [{ kind: "select", requestId: "q", title: "Which?", options: ["A"] }],
            },
          ]),
        ),
      }),
      nowMs,
    );
    return (id: string) => model.recencyOrder.find((entry) => entry.session.id === id)!;
  };
  const at = { updatedAt: isoDaysAgo(0) };
  const running = { ...at, status: "running" as const };
  const results = [
    runningSource(
      entriesFor(
        [session("p", "P", running), session("c", "C", running)],
        [link("a", "p", "c")],
      )("p"),
    ),
    runningSource(
      entriesFor([session("p", "P", at), session("c", "C", running)], [link("a", "p", "c")])("p"),
    ),
    ...(() => {
      const get = entriesFor(
        [session("p", "P", at), session("m", "M", at), session("l", "L", running)],
        [link("a", "p", "m"), link("b", "m", "l")],
      );
      return [runningSource(get("p")), runningSource(get("m"))];
    })(),
    runningSource(entriesFor([session("p", "P", running)], [])("p")),
    runningSource(
      entriesFor(
        [session("p", "P", at), session("w", "W", at), session("r", "R", running)],
        [link("a", "p", "w"), link("b", "p", "r")],
        ["w"],
      )("p"),
    ),
    runningSource(
      entriesFor([session("p", "P", at), session("c", "C", at)], [link("a", "p", "c")])("p"),
    ),
  ];
  expect(results).toEqual([
    "own",
    "rolled-up",
    "rolled-up",
    "rolled-up",
    "own",
    undefined,
    undefined,
  ]);
});

test("a workflow's subtask lead nests under the workflow and has its own pills", () => {
  const input = state(
    [
      workspace("main", "Main", [session("W", "Workflow", { updatedAt: isoDaysAgo(0) })]),
      workspace(
        "task",
        "Task",
        [
          session("L", "Subtask lead", { updatedAt: isoDaysAgo(0) }),
          session("I", "Implementer", { updatedAt: isoDaysAgo(0) }),
        ],
        { kind: "worktree", usesOpenSpec: true },
      ),
    ],
    {
      childThreadLinks: [{ ...link("a", "L", "I", "task", "task"), role: "implementer" }],
      workflows: [
        {
          id: "wf",
          workspaceId: "main",
          sessionId: "W",
          parentTask: "TASK-1",
          parentTitle: "Epic",
          concurrency: 1,
          nodes: [
            {
              taskId: "TASK-1.1",
              title: "Subtask",
              ordinal: 1,
              waitsOn: [],
              status: "running",
              lead: { workspaceId: "task", sessionId: "L" },
            },
          ],
        },
      ],
    },
  );
  const model = buildThreadSidebarModel(input, nowMs);
  const workflow = model.workspaceGroups
    .flatMap((group) => group.threads)
    .find((entry) => entry.session.id === "W")!;
  const lead = workflow.children?.find((entry) => entry.session.id === "L");
  expect(lead?.parentKey).toBe("main:W");
  const rows = flattenThreadTrees(
    model.workspaceGroups.flatMap((group) => group.threads),
    new Set(["main:W", "task:L"]),
  );
  expect(rows.map((entry) => entry.session.id)).toEqual(["W", "L"]);
  const pills = (workspaceId: string, sessionId: string) =>
    taskThreadsOf(input, { workspaceId, sessionId })?.map((thread) => [
      thread.sessionId,
      thread.role,
      thread.label,
    ]);
  const expected = [
    ["L", "lead", "Lead"],
    ["I", "implementer", "Implementer"],
  ];
  expect(pills("task", "L")).toEqual(expected);
  expect(pills("task", "I")).toEqual(expected);
  const workflowPills = pills("main", "W");
  expect(JSON.stringify(workflowPills ?? [])).not.toMatch(/"(L|I)"/);
});

test("lookups for every thread walk one list of child links once", () => {
  let walks = 0;
  // Each walk of the list reads its first link once.
  const links = new Proxy(
    [
      { ...link("a", "L", "I", "task", "task"), role: "implementer" as const },
      link("b", "I", "H", "task", "task"),
    ],
    {
      get(target, property, receiver): unknown {
        if (property === "0") walks += 1;
        return Reflect.get(target, property, receiver);
      },
    },
  );
  const input = state(
    [
      workspace(
        "task",
        "Task",
        ["L", "I", "H"].map((id) => session(id, id, { updatedAt: isoDaysAgo(0) })),
        { kind: "worktree", usesOpenSpec: true },
      ),
    ],
    { childThreadLinks: links },
  );
  for (const sessionId of ["L", "I", "H", "L", "I", "H"]) {
    const ref = { workspaceId: "task", sessionId };
    expect(taskLeadOf(input, ref)).toEqual({ workspaceId: "task", sessionId: "L" });
    expect(taskThreadsOf(input, ref)?.map((thread) => thread.sessionId)).toEqual(["L", "I", "H"]);
    expect(readOnlyEntryOf(input, ref)?.thread.sessionId).toBe(sessionId === "L" ? undefined : "L");
  }
  expect(walks).toBe(1);
});

test("a task with no lead session has no pills", () => {
  const input = state(
    [
      workspace("task", "Task", [session("I", "Implementer", { updatedAt: isoDaysAgo(0) })], {
        kind: "worktree",
        usesOpenSpec: true,
      }),
    ],
    { childThreadLinks: [{ ...link("a", "L", "I", "task", "task"), role: "implementer" }] },
  );
  expect(taskThreadsOf(input, { workspaceId: "task", sessionId: "I" })).toEqual([]);
});

test("a thread of a removed worktree is flagged in every entry kind", () => {
  const archivedAt = isoDaysAgo(1);
  const root = workspace("root", "Root", []);
  const linked = workspace(
    "linked",
    "Linked",
    [session("a", "Linked archived", { updatedAt: archivedAt, archivedAt })],
    { kind: "worktree", rootWorkspaceId: "root", worktreeRemoved: true },
  );
  const orphan = workspace(
    "orphan",
    "Orphan",
    [session("b", "Orphan archived", { updatedAt: archivedAt, archivedAt })],
    { kind: "worktree", rootWorkspaceId: "missing-root", worktreeRemoved: true },
  );
  const record: WorktreeRecord = {
    id: "linked",
    rootWorkspaceId: "root",
    linkedWorkspaceId: "linked",
    name: "Linked",
    path: linked.path,
    status: "ready",
    updatedAt: archivedAt,
  };
  const model = buildThreadSidebarModel(
    state([root, linked, orphan], { worktreesByWorkspace: { root: [record] } }),
    nowMs,
  );
  const flags = Object.fromEntries(
    model.archivedThreads.map((entry) => [entry.session.id, entry.worktreeRemoved]),
  );
  expect(flags).toEqual({ a: true, b: true });
});

test("a removed worktree listed as a primary folder still has no Restore", () => {
  const archivedAt = isoDaysAgo(1);
  const gone = workspace(
    "gone",
    "Gone",
    [session("a", "Gone archived", { updatedAt: archivedAt, archivedAt })],
    { worktreeRemoved: true },
  );
  const model = buildThreadSidebarModel(state([gone]), nowMs);
  expect(model.archivedThreads.map((entry) => entry.worktreeRemoved)).toEqual([true]);
});

test("each kind of thread gets its read-only entry", () => {
  const at = { updatedAt: isoDaysAgo(0) };
  const input = state(
    [
      workspace("main", "Main", [
        session("W", "Workflow", at),
        session("P", "Plain", at),
        session("PC", "Plain child", at),
      ]),
      workspace(
        "sub",
        "Subtask",
        [
          session("L", "Subtask lead", at),
          session("I", "Implementer", at),
          session("H", "Helper", at),
          session("HH", "Helper of implementer", at),
        ],
        { kind: "worktree", usesOpenSpec: true },
      ),
      workspace(
        "task",
        "Task",
        [session("T", "Task lead", at), session("TI", "Task implementer", at)],
        { kind: "worktree", usesOpenSpec: true },
      ),
    ],
    {
      childThreadLinks: [
        { ...link("a", "L", "I", "sub", "sub"), role: "implementer" },
        link("b", "L", "H", "sub", "sub"),
        link("c", "I", "HH", "sub", "sub"),
        { ...link("d", "T", "TI", "task", "task"), role: "implementer" },
        link("e", "P", "PC", "main", "main"),
      ],
      workflows: [
        {
          id: "wf",
          workspaceId: "main",
          sessionId: "W",
          parentTask: "TASK-1",
          parentTitle: "Epic",
          concurrency: 1,
          nodes: [
            {
              taskId: "TASK-1.1",
              title: "Subtask",
              ordinal: 1,
              waitsOn: [],
              status: "merged",
              lead: { workspaceId: "sub", sessionId: "L" },
            },
          ],
        },
      ],
    },
  );
  const entry = (workspaceId: string, sessionId: string) =>
    readOnlyEntryOf(input, { workspaceId, sessionId });
  const workflow = { kind: "workflow", thread: { workspaceId: "main", sessionId: "W" } };
  for (const id of ["L", "I", "H", "HH"]) expect(entry("sub", id)).toEqual(workflow);
  expect(entry("task", "TI")).toEqual({
    kind: "lead",
    thread: { workspaceId: "task", sessionId: "T" },
  });
  expect(entry("main", "W")).toBeUndefined();
  expect(entry("task", "T")).toBeUndefined();
  expect(entry("main", "P")).toBeUndefined();
  expect(entry("main", "PC")).toBeUndefined();
});

test("a starting thread hides its session in the sidebar until the start ends", () => {
  const start = {
    id: "P1:s1",
    workspaceId: "P1",
    sessionId: "s1",
    rootWorkspaceId: "P1",
    environment: "local" as const,
    prompt: "Hi",
    createdAt: "2026-09-21T12:00:00.000Z",
    status: "running" as const,
    steps: [],
  };
  const base = [
    workspace("P1", "proj", [session("s1", "New thread", { updatedAt: isoDaysAgo(0) })]),
  ];
  const model = buildThreadSidebarModel(state(base, { threadStarts: [start] }), nowMs);
  const rows = model.workspaceGroups.find((group) => group.workspace.id === "P1")!.rows;
  expect(rows.map((row) => row.kind)).toEqual(["start"]);
  expect(model.recencyOrder.some((entry) => entry.session.id === "s1")).toBe(false);
  const ended = buildThreadSidebarModel(state(base, { threadStarts: [] }), nowMs);
  const endedRows = ended.workspaceGroups.find((group) => group.workspace.id === "P1")!.rows;
  expect(endedRows.map((row) => row.kind)).toEqual(["thread"]);
});

const WAKE = "2026-12-24T14:30:00.000Z";

function scheduled(
  id: string,
  workspaceId: string,
  sessionId: string,
  extra: Partial<ScheduledTaskRecord> = {},
): ScheduledTaskRecord {
  return {
    id,
    title: id,
    instruction: "check",
    status: "active",
    schedule: { kind: "interval", everyMs: 600_000 },
    target: { kind: "existing-thread", workspaceId, sessionId },
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T09:00:00.000Z",
    nextRunAt: WAKE,
    runs: [],
    ...extra,
  };
}

test("quiet mark priority", () => {
  const at = { updatedAt: isoDaysAgo(0) };
  const ask = (id: string) => ({
    [`ws:${id}`]: {
      statuses: [],
      widgets: [],
      notices: [],
      pendingDialogs: [
        { kind: "select" as const, requestId: "q", title: "Which?", options: ["A"] },
      ],
    },
  });
  const workspacesFor = (overrides: { ibRunning?: boolean }) => [
    workspace("ws", "Main", [
      session("P", "P", at),
      session("P2", "P2", at),
      session("P3", "P3", at),
      session("P4", "P4", at),
      session("P5", "P5", { ...at, status: "running" }),
      session("P6", "P6", at),
      session("P7", "P7", { ...at, status: "failed" }),
      session("P8", "P8", { ...at, hasUnseenUpdate: true }),
      session("P9", "P9", { ...at, pause: { state: "paused" } as SessionRecord["pause"] }),
      session("P10", "P10", { ...at, pause: { state: "pausing" } as SessionRecord["pause"] }),
      session("P11", "P11", { ...at, turnWait: "slot" }),
      session("P12", "P12", { ...at, turnWait: "load" }),
      session("P13", "[Ready] Ship it", at),
      session("P14", "P14", at),
      session("P14c", "[CI] Fix it", at),
      session("P15", "P15", at),
      session("P15c", "P15c", { ...at, turnWait: "slot" }),
      session("P16", "P16", at),
      session("P16c", "P16c", { ...at, turnWait: "load" }),
      session("P17", "[CI] Hold it", at),
      session("P17c", "P17c", { ...at, turnWait: "slot" }),
    ]),
    workspace(
      "tA",
      "task-a",
      [
        session("LA", "[CI] Ship it", at),
        session("BA", "Babysitter A", at),
        session("IA", "Implementer A", at),
      ],
      { kind: "worktree", usesOpenSpec: true },
    ),
    workspace(
      "tB",
      "task-b",
      [
        session("LB", "[Merge] Tidy it", at),
        session("BB", "Babysitter B", at),
        session("IB", "Implementer B", {
          ...at,
          status: overrides.ibRunning === false ? "idle" : "running",
        }),
      ],
      { kind: "worktree", usesOpenSpec: true },
    ),
  ];
  const build = (
    overrides: { ibRunning?: boolean; pPaused?: boolean; ibTask?: boolean },
    previous?: ReturnType<typeof buildThreadSidebarModel>,
    workspaces = workspacesFor(overrides),
  ) => {
    const tasks = [
      scheduled("t-p", "ws", "P", overrides.pPaused ? { status: "paused" } : {}),
      scheduled("t-p2", "ws", "P2", { status: "paused" }),
      scheduled("t-p3", "ws", "P3", { status: "completed" }),
      scheduled("t-p4", "ws", "P4", { target: { kind: "new-thread", workspaceId: "ws" } }),
      ...["P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12", "P13", "P14", "P15", "P16"].map((id) =>
        scheduled(`t-${id}`, "ws", id),
      ),
      scheduled("t-ba", "tA", "BA"),
      scheduled("t-bb", "tB", "BB"),
      ...(overrides.ibTask
        ? [scheduled("t-ib", "tB", "IB", { nextRunAt: "2026-12-24T16:00:00.000Z" })]
        : []),
    ];
    return buildThreadSidebarModel(
      state(workspaces, {
        scheduledTasks: tasks,
        sessionExtensionUiBySession: ask("P6"),
        childThreadLinks: [
          link("c0", "P14", "P14c"),
          link("c5", "P15", "P15c"),
          link("c6", "P16", "P16c"),
          link("c7", "P17", "P17c"),
          { ...link("c1", "LA", "BA", "tA", "tA"), role: "babysitter" },
          { ...link("c2", "LA", "IA", "tA", "tA"), role: "implementer" },
          { ...link("c3", "LB", "BB", "tB", "tB"), role: "babysitter" },
          { ...link("c4", "LB", "IB", "tB", "tB"), role: "implementer" },
        ],
      }),
      nowMs,
      previous,
    );
  };
  const find = (model: ReturnType<typeof build>, id: string) => {
    const found = flattenThreadTrees(model.recencyOrder).find((entry) => entry.session.id === id);
    if (!found) throw new Error(`${id} missing`);
    return found;
  };
  const firstWorkspaces = workspacesFor({});
  const first = build({}, undefined, firstWorkspaces);
  const ids = [
    "P",
    "P2",
    "P3",
    "P4",
    "P5",
    "P6",
    "P7",
    "P8",
    "P9",
    "P10",
    "P11",
    "P12",
    "P13",
    "P14",
    "P15",
    "P16",
    "P17",
    "BA",
    "IA",
    "LA",
    "BB",
    "LB",
  ];
  expect(ids.map((id) => threadIndicator(find(first, id)))).toEqual([
    "sleeping",
    "none",
    "none",
    "none",
    "running",
    "waiting",
    "sleeping",
    "sleeping",
    "user-paused",
    "pausing",
    "slot",
    "paused",
    "ready",
    "sleeping",
    "slot",
    "paused",
    "slot",
    "ci",
    "none",
    "ci",
    "sleeping",
    "running",
  ]);
  expect(quietMark(find(first, "P"))).toEqual({ kind: "sleeping", source: "own", wakeAt: WAKE });
  expect(quietMark(find(first, "BA"))).toEqual({ kind: "ci", source: "own", wakeAt: WAKE });
  expect(quietMark(find(first, "LA"))).toEqual({ kind: "ci", source: "own" });
  expect(quietMark(find(first, "P14"))).toEqual({ kind: "sleeping", source: "own", wakeAt: WAKE });
  for (const id of ["IA", "P5", "P9", "P11", "P13"]) {
    expect(quietMark(find(first, id))).toBeUndefined();
  }

  const calm = build({ ibRunning: false, ibTask: true });
  expect(threadIndicator(find(calm, "LB"))).toBe("sleeping");
  expect(quietMark(find(calm, "LB"))).toEqual({
    kind: "sleeping",
    source: "rolled-up",
    wakeAt: WAKE,
  });

  const second = build({ pPaused: true }, first, firstWorkspaces);
  expect(threadIndicator(find(second, "P"))).toBe("none");
});

test("quiet mark titles say when the thread wakes", () => {
  const nowDate = new Date("2026-12-24T09:00:00.000Z");
  const title = (mark: Parameters<typeof quietMarkTitle>[0]) =>
    quietMarkTitle(mark, nowDate, "en-GB", "UTC");
  expect([
    title({ kind: "sleeping", source: "own", wakeAt: WAKE }),
    title({ kind: "sleeping", source: "own", wakeAt: "2026-12-26T14:30:00.000Z" }),
    title({ kind: "ci", source: "own", wakeAt: WAKE }),
    title({ kind: "ci", source: "own" }),
    title({ kind: "ci", source: "rolled-up" }),
    title({ kind: "sleeping", source: "rolled-up", wakeAt: WAKE }),
  ]).toEqual([
    "Sleeping - wakes 14:30",
    "Sleeping - wakes 26 Dec, 14:30",
    "Waiting for CI checks - next check 14:30",
    "Waiting for CI checks",
    "A child thread is waiting for CI checks",
    "A child thread is sleeping - wakes 14:30",
  ]);
});

test("rolled-up workers name roles in order, then count helpers", () => {
  const at = { updatedAt: isoDaysAgo(0) };
  const names = (runningIds: readonly string[]) => {
    const ids = ["lead", "I1", "I2", "R", "D", "B", "H1", "H2", "H3"];
    const sessions = ids.map((id) =>
      session(id, id, runningIds.includes(id) ? { ...at, status: "running" as const } : at),
    );
    const worker = (
      id: string,
      parent: string,
      role?: ChildThreadLink["role"],
    ): ChildThreadLink => ({
      ...link(`l-${id}`, parent, id, "task", "task"),
      ...(role ? { role } : {}),
    });
    const model = buildThreadSidebarModel(
      state([workspace("task", "Task", sessions, { kind: "worktree", usesOpenSpec: true })], {
        childThreadLinks: [
          worker("I1", "lead", "implementer"),
          worker("I2", "lead", "implementer"),
          worker("R", "lead", "reviewer"),
          worker("D", "lead", "designer"),
          worker("B", "lead", "babysitter"),
          worker("H1", "lead"),
          worker("H2", "H1"),
          worker("H3", "lead"),
        ],
      }),
      nowMs,
    );
    return rolledUpWorkers(model.recencyOrder.find((entry) => entry.session.id === "lead")!);
  };
  expect([
    names(["I1", "I2", "R", "H2", "H3"]),
    names(["H2"]),
    names(["B", "D"]),
    names(["B", "R", "I1", "D"]),
  ]).toEqual([
    "Implementer, Reviewer, 2 helpers",
    "1 helper",
    "Designer, PR Babysitter",
    "Designer, Implementer, Reviewer, PR Babysitter",
  ]);
});

test("a workflow row names its running subtasks by backlog id", () => {
  const at = { updatedAt: isoDaysAgo(0) };
  const running = { ...at, status: "running" as const };
  const model = buildThreadSidebarModel(
    state(
      [
        workspace("main", "Main", [session("W", "Workflow", at)]),
        workspace(
          "task",
          "Task",
          [
            session("L14", "L14", running),
            session("L12", "L12", at),
            session("I12", "I12", running),
            session("L13", "L13", at),
            session("L9", "L9", running),
          ],
          { kind: "worktree", usesOpenSpec: true },
        ),
      ],
      {
        childThreadLinks: [{ ...link("a", "L12", "I12", "task", "task"), role: "implementer" }],
        workflows: [
          {
            id: "wf",
            workspaceId: "main",
            sessionId: "W",
            parentTask: "TASK-1",
            parentTitle: "Epic",
            concurrency: 4,
            nodes: [
              ["TASK-14", "L14"],
              ["TASK-12", "L12"],
              ["TASK-13", "L13"],
              ["TASK-9", "L9"],
            ].map(([taskId, lead], index) => ({
              taskId: taskId!,
              title: taskId!,
              ordinal: index + 1,
              waitsOn: [],
              status: "running" as const,
              lead: { workspaceId: "task", sessionId: lead! },
            })),
          },
        ],
      },
    ),
    nowMs,
  );
  const workflow = model.workspaceGroups
    .flatMap((group) => group.threads)
    .find((entry) => entry.session.id === "W")!;
  expect(rolledUpWorkers(workflow)).toBe("TASK-9, TASK-12, TASK-14");
});

test("a thread waiting for an MCP server has the waiting mark and so do its parents", () => {
  const at = { updatedAt: isoDaysAgo(0) };
  const worktree = (id: string, sessions: readonly SessionRecord[]) =>
    workspace(id, id, sessions, {
      kind: "worktree",
      rootWorkspaceId: "main",
      branchName: id,
      usesOpenSpec: true,
    });
  const worktreeRecord = (id: string): WorktreeRecord => ({
    id: `rec-${id}`,
    rootWorkspaceId: "main",
    linkedWorkspaceId: id,
    name: id,
    path: `/tmp/${id}`,
    status: "ready",
    branchName: id,
    updatedAt: at.updatedAt,
  });
  const wait = (name: string) => [
    { id: `mcp-wait:${name}`, server: name, state: "needs-sign-in" as const },
  ];
  const input = state(
    [
      workspace("main", "Main", [session("F", "Workflow", at), session("A", "Plain thread", at)]),
      worktree("task", [session("T", "Task lead", at), session("R", "Reviewer", at)]),
      worktree("sub", [session("L", "Subtask lead", at)]),
    ],
    {
      worktreesByWorkspace: { main: [worktreeRecord("task"), worktreeRecord("sub")] },
      childThreadLinks: [{ ...link("r", "T", "R", "task", "task"), role: "reviewer" }],
      workflows: [
        {
          id: "wf",
          workspaceId: "main",
          sessionId: "F",
          parentTask: "TASK-1",
          parentTitle: "Epic",
          concurrency: 1,
          nodes: [
            {
              taskId: "TASK-1.1",
              title: "Subtask",
              ordinal: 1,
              waitsOn: [],
              status: "running",
              lead: { workspaceId: "sub", sessionId: "L" },
            },
          ],
        },
      ],
      mcpWaitsBySession: { "task:R": wait("github"), "sub:L": wait("linear"), "main:A": wait("x") },
    },
  );
  const marks = (value: DesktopAppState) => {
    const model = buildThreadSidebarModel(value, nowMs);
    const entries = flattenThreadTrees(model.workspaceGroups.flatMap((group) => group.threads));
    return {
      waiting: entries
        .filter((entry) => threadIndicator(entry) === "waiting")
        .map((entry) => entry.session.id)
        .sort(),
      quick: entries.filter((entry) => entry.quickAnswer).map((entry) => entry.session.id),
    };
  };

  expect(marks(input)).toEqual({ waiting: ["A", "F", "L", "R", "T"], quick: [] });
  expect(waitingThreadCount(input)).toBe(3);
  const without = { ...input, mcpWaitsBySession: {} };
  expect(marks(without)).toEqual({ waiting: [], quick: [] });
  expect(waitingThreadCount(without)).toBe(0);
});
