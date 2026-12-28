import { expect, test } from "@playwright/test";
import {
  createEmptyDesktopAppState,
  type ChildThreadLink,
  type DesktopAppState,
  type SessionRecord,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import {
  mergeQueueViews,
  type MergeLaneRecord,
  type MergeQueueEntryRecord,
  type MergeQueueFix,
  type MergeQueueStep,
} from "../../contracts/merge-queue";
import {
  buildThreadSidebarModel,
  listedThreadKeys,
  threadIndicator,
  type ThreadListEntry,
} from "../../contracts/thread-groups";

const NOW = Date.parse("2026-12-26T10:00:00.000Z");

function entry(
  name: string,
  lane: { repository: string; base: string },
  step: MergeQueueStep,
  extra: Partial<MergeQueueEntryRecord> = {},
): MergeQueueEntryRecord {
  return {
    id: name,
    workspaceId: `ws-${name}`,
    sessionId: name,
    path: `/tmp/${name}`,
    pr: 20,
    url: "https://github.com/acme/widgets/pull/20",
    joinedAt: "2026-12-26T09:00:00.000Z",
    stepSince: "2026-12-26T09:00:00.000Z",
    ...lane,
    step,
    ...extra,
  };
}

function session(id: string, title: string): SessionRecord {
  return {
    id,
    title,
    preview: "",
    status: "idle",
    hasUnseenUpdate: false,
    updatedAt: "2026-12-26T09:30:00.000Z",
  };
}

function workspace(id: string, sessions: SessionRecord[]): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "worktree",
    isGitRepository: true,
    usesOpenSpec: true,
    sessions,
  };
}

function flatten(rows: readonly ThreadListEntry[]): ThreadListEntry[] {
  return rows.flatMap((row) => [row, ...flatten(row.children ?? [])]);
}

const widgets = { repository: "acme/widgets", base: "jk" };

test("the approved line names what the task is doing", () => {
  const green = { green: true };
  const entries: MergeQueueEntryRecord[] = [
    entry("A", widgets, "updating"),
    entry("B", widgets, "waiting", green),
    entry("C", widgets, "waiting", { green: false }),
    entry("D", widgets, "waiting", green),
    entry("E", widgets, "fixing", { fix: "ci" as MergeQueueFix }),
    entry("F", widgets, "fixing", { fix: "update" as MergeQueueFix }),
    entry("G", widgets, "fixing", { fix: "merge" as MergeQueueFix }),
    entry("H", { repository: "acme/h", base: "jk" }, "checks", { testedHead: "h1" }),
    entry("I", { repository: "acme/i", base: "jk" }, "checks", {
      testedHead: "i1",
      rerunHead: "i1",
    }),
    entry("J", { repository: "acme/j", base: "jk" }, "merging", { testedHead: "j1" }),
    entry("K", { repository: "acme/k", base: "jk" }, "waiting", green),
  ];
  const lanes: MergeLaneRecord[] = [
    { repository: "acme/k", base: "jk", ejectsInRow: 3, pausedAt: "2026-12-26T09:50:00.000Z" },
  ];
  const mergeQueue = mergeQueueViews(entries, lanes, (record) => `Task ${record.id}`);
  const leads = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
  const babysitter = session("BS", "Babysitter");
  const workspaces = leads.map((name) =>
    workspace(
      `ws-${name}`,
      name === "A" ? [session(name, `Task ${name}`), babysitter] : [session(name, `Task ${name}`)],
    ),
  );
  const childThreadLinks: ChildThreadLink[] = [
    {
      parentWorkspaceId: "ws-A",
      parentSessionId: "A",
      childWorkspaceId: "ws-A",
      childSessionId: "BS",
      role: "babysitter",
    } as ChildThreadLink,
  ];
  const state: DesktopAppState = {
    ...createEmptyDesktopAppState(),
    workspaces,
    workspaceOrder: [],
    childThreadLinks,
    mergeQueue,
  };
  const rows = flatten([
    ...buildThreadSidebarModel(state, NOW).workspaceGroups.flatMap((group) => group.threads),
  ]);
  const lineOf = (id: string) => rows.find((row) => row.session.id === id)?.mergeStatus;
  expect(lineOf("A")).toBe("Approved for merge - updating with base");
  expect(lineOf("B")).toBe("Approved for merge - 2 of 4 in queue");
  expect(lineOf("C")).toBe("Approved for merge - 3 of 4 in queue, checks not passing");
  expect(lineOf("D")).toBe("Approved for merge - 4 of 4 in queue");
  expect(lineOf("E")).toBe("Approved for merge - fixing CI");
  expect(lineOf("F")).toBe("Approved for merge - fixing the update with base");
  expect(lineOf("G")).toBe("Approved for merge - fixing the merge");
  expect(lineOf("H")).toBe("Approved for merge - waiting for CI");
  expect(lineOf("I")).toBe("Approved for merge - re-running failed checks");
  expect(lineOf("J")).toBe("Approved for merge - merging");
  expect(lineOf("K")).toBe("Approved for merge - 1 of 1 in queue, lane paused");
  expect(lineOf("L")).toBeUndefined();
  expect(rows.find((row) => row.session.id === "BS")?.mergeStatus).toBeUndefined();
  expect(rows.find((row) => row.session.id === "L")).toBeDefined();
  expect(rows.some((row) => row.session.id === "BS")).toBe(true);

  const placeOf = (id: string) => rows.find((row) => row.session.id === id)?.mergePlace;
  expect(placeOf("A")).toMatchObject({ step: "updating", head: true });
  expect(placeOf("B")).toMatchObject({ step: "waiting", head: false, position: 2 });
  expect(placeOf("D")).toMatchObject({ position: 4 });
  expect(placeOf("E")).toMatchObject({ step: "fixing" });
  expect(placeOf("L")).toBeUndefined();
  expect(placeOf("BS")).toBeUndefined();
});

test("a queued lead is not marked as ready for the user", () => {
  const sessions = [session("Q", "[Ready] Queued task"), session("R", "[Ready] Waiting task")];
  const state: DesktopAppState = {
    ...createEmptyDesktopAppState(),
    workspaces: [workspace("ws-Q", [sessions[0]!]), workspace("ws-R", [sessions[1]!])],
    workspaceOrder: [],
    mergeQueue: mergeQueueViews([entry("Q", widgets, "waiting")], [], () => "Queued task"),
  };
  const rows = flatten(
    buildThreadSidebarModel(state, NOW).workspaceGroups.flatMap((group) => group.threads),
  );
  const row = (id: string) => rows.find((candidate) => candidate.session.id === id)!;
  expect(threadIndicator(row("Q"))).not.toBe("ready");
  expect(threadIndicator(row("R"))).toBe("ready");
});

test("the sidebar's listed threads include leads in task worktrees and their workers, not archived threads", () => {
  const archived: SessionRecord = {
    ...session("OLD", "Old task"),
    archivedAt: "2026-12-26T08:00:00.000Z",
  };
  const state: DesktopAppState = {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("ws-A", [session("A", "Task A"), session("BS", "Babysitter")]),
      workspace("ws-OLD", [archived]),
    ],
    workspaceOrder: [],
    childThreadLinks: [
      {
        parentWorkspaceId: "ws-A",
        parentSessionId: "A",
        childWorkspaceId: "ws-A",
        childSessionId: "BS",
        role: "babysitter",
      } as ChildThreadLink,
    ],
  };
  const keys = listedThreadKeys(buildThreadSidebarModel(state, NOW));
  expect(keys.has("ws-A:A")).toBe(true);
  expect(keys.has("ws-A:BS")).toBe(true);
  expect(keys.has("ws-OLD:OLD")).toBe(false);
  expect(keys.has("ws-A:missing")).toBe(false);
});

test("the texts name the recorded checks", () => {
  const checks = (total: number, done: number, failed: string[] = []) => ({ total, done, failed });
  const red = ["lint", "unit"];
  const viewOf = (step: MergeQueueStep, extra: Partial<MergeQueueEntryRecord>) =>
    mergeQueueViews([entry("A", widgets, step, extra)], [], () => "Task")[0]!.entries[0]!;
  const views = [
    viewOf("waiting", { green: false, checks: checks(4, 4, red) }),
    viewOf("waiting", { green: false, checks: checks(4, 3, red) }),
    viewOf("waiting", { green: false, checks: checks(4, 1) }),
    viewOf("waiting", { green: false }),
    viewOf("checks", { testedHead: "h", checks: checks(4, 1) }),
    viewOf("checks", { testedHead: "h" }),
    viewOf("checks", { testedHead: "h", rerunHead: "h", checks: checks(4, 1) }),
    viewOf("fixing", { fix: "ci", retrying: ["Vercel", "deploy"] }),
  ];
  expect(views.map((view) => view.stepText)).toEqual([
    "Checks failing: lint, unit",
    "Checks failing: lint, unit - 3 of 4 done",
    "Checks running - 1 of 4 done",
    "Waiting for its checks to pass",
    "Waiting for CI - 1 of 4 checks done",
    "Waiting for CI",
    "Re-running failed checks",
    "Waiting to retry Vercel, deploy",
  ]);
  expect(views.map((view) => view.statusText)).toEqual(
    [
      "1 of 1 in queue, failing: lint, unit",
      "1 of 1 in queue, failing: lint, unit",
      "1 of 1 in queue, checks running, 1 of 4 done",
      "1 of 1 in queue, checks not passing",
      "waiting for CI, 1 of 4 checks done",
      "waiting for CI",
      "re-running failed checks",
      "waiting to retry Vercel, deploy",
    ].map((text) => `Approved for merge - ${text}`),
  );
});
