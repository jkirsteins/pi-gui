import { expect, test } from "@playwright/test";
import {
  descendantThreads,
  selectionAfterArchivingFamily,
} from "../../electron/workspace/archive-family";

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
    clearLastError: true,
    activeView: "new-thread",
  });
});

test("archiving threads that are not on screen leaves the selection alone", () => {
  const state = { selectedWorkspaceId: "ws", selectedSessionId: "elsewhere" };
  expect(selectionAfterArchivingFamily(state, [target("lead"), target("impl")], "root")).toEqual({
    selectedWorkspaceId: "ws",
    selectedSessionId: "elsewhere",
    clearLastError: true,
    activeView: "threads",
  });
});
