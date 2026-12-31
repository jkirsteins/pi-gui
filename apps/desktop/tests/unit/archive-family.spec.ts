import { expect, test } from "@playwright/test";
import {
  descendantThreads,
  selectionAfterArchive,
  selectionAfterHeldArchive,
  selectionAfterArchivingFamily,
} from "../../contracts/archive-family";
import { session, stateOf } from "./phone-fake-host";

const link = (parent: string, child: string, workspace = "ws") => ({
  parentWorkspaceId: workspace,
  parentSessionId: parent,
  childWorkspaceId: workspace,
  childSessionId: child,
});
const target = (sessionId: string, workspaceId = "ws") => ({ workspaceId, sessionId });

test("a thread's descendants are its children and their children, each once", () => {
  const links = [
    link("lead", "impl"),
    link("lead", "sitter"),
    link("sitter", "fixer"),
    link("other", "x"),
  ];
  expect(descendantThreads(links, target("lead"))).toEqual([
    target("impl"),
    target("sitter"),
    target("fixer"),
  ]);
  expect(descendantThreads(links, target("impl"))).toEqual([]);
});

test("a loop in the saved links does not hang or repeat a thread", () => {
  const links = [link("a", "b"), link("b", "a")];
  expect(descendantThreads(links, target("a"))).toEqual([target("b")]);
});

test("children in another workspace are found by workspace and session together", () => {
  const links = [
    {
      parentWorkspaceId: "ws",
      parentSessionId: "lead",
      childWorkspaceId: "wt",
      childSessionId: "impl",
    },
    {
      parentWorkspaceId: "other",
      parentSessionId: "lead",
      childWorkspaceId: "other",
      childSessionId: "nope",
    },
  ];
  expect(descendantThreads(links, target("lead"))).toEqual([target("impl", "wt")]);
});

test("archiving the thread on screen, or its parent, leaves the New thread screen for that project", () => {
  const state = { selectedWorkspaceId: "wt", selectedSessionId: "impl" };
  expect(
    selectionAfterArchivingFamily(state, [target("lead", "wt"), target("impl", "wt")], "root"),
  ).toEqual({
    selectedWorkspaceId: "root",
    selectedSessionId: "",
    activeView: "new-thread",
  });
});

test("archiving threads that are not on screen leaves the selection alone", () => {
  const state = { selectedWorkspaceId: "ws", selectedSessionId: "elsewhere" };
  expect(selectionAfterArchivingFamily(state, [target("lead"), target("impl")], "root")).toEqual({
    selectedWorkspaceId: "ws",
    selectedSessionId: "elsewhere",
    activeView: "threads",
  });
});

test("a window that moved while an archive was held keeps its view", () => {
  const before = {
    selectedWorkspaceId: "ws",
    selectedSessionId: "a",
    activeView: "threads" as const,
  };
  const sessions = [session("a", "A"), session("b", "B")];
  const moved = stateOf(sessions, {
    selectedWorkspaceId: "ws",
    selectedSessionId: "a",
    activeView: "thread-start",
  });
  expect(selectionAfterHeldArchive(before, moved, target("a"), [])).toBeUndefined();
  const same = stateOf(sessions, {
    selectedWorkspaceId: "ws",
    selectedSessionId: "a",
    activeView: "threads",
  });
  expect(selectionAfterHeldArchive(before, same, target("a"), [])).toEqual(
    selectionAfterArchive(same, target("a"), []),
  );
});

test("a window that picked another start while an archive was held keeps its view", () => {
  const before = {
    activeView: "thread-start" as const,
    selectedWorkspaceId: "W",
    selectedSessionId: "B",
    selectedStartId: "start-1",
  };
  const state = { ...before, selectedStartId: "start-2", workspaces: [] };
  expect(selectionAfterHeldArchive(before, state, target("A", "W"), [])).toBeUndefined();
});

test("archiving the last open thread of a project leads to its New thread screen", () => {
  const running = { status: "running" as const, archivePending: true as const };
  const only = (thread: Parameters<typeof session>[2]) =>
    stateOf([session("a", "A", thread)], {
      selectedWorkspaceId: "ws",
      selectedSessionId: "a",
      activeView: "threads",
    });
  const inWorktree = (other: Parameters<typeof session>[2]) => {
    const state = stateOf([session("r", "R", other)], {
      selectedWorkspaceId: "wt",
      selectedSessionId: "a",
      activeView: "threads",
    });
    const root = state.workspaces[0]!;
    const worktree = {
      ...root,
      id: "wt",
      kind: "worktree" as const,
      rootWorkspaceId: root.id,
      sessions: [session("a", "A")],
    };
    return { ...state, workspaces: [root, worktree] };
  };
  const newThread = { selectedWorkspaceId: "ws", selectedSessionId: "", activeView: "new-thread" };

  expect(selectionAfterArchive(only({}), target("a"), [])).toEqual(newThread);
  const archived = inWorktree({ archivedAt: "2026-01-01T00:00:00.000Z" });
  expect(selectionAfterArchive(archived, target("a", "wt"), [])).toEqual(newThread);
  expect(selectionAfterArchive(inWorktree({}), target("a", "wt"), [])).toEqual({
    selectedWorkspaceId: "ws",
    selectedSessionId: "r",
    activeView: "threads",
  });
  expect(selectionAfterArchive(only(running), target("a"), [])).toEqual(newThread);

  const linked = inWorktree({});
  const [other, worktree] = linked.workspaces;
  const orphaned = {
    ...linked,
    workspaces: [other!, { ...worktree!, rootWorkspaceId: "removed" }],
  };
  expect(selectionAfterArchive(orphaned, target("a", "wt"), [])).toEqual({
    ...newThread,
    selectedWorkspaceId: "wt",
  });
});
