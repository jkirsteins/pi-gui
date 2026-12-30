import { expect, test } from "@playwright/test";
import { ThreadTree } from "../../contracts/client-core";
import type { ChildThreadLink, WorkspaceRecord } from "../../contracts/desktop-state";
import { readOnlyEntryOf, taskThreadsOf } from "../../contracts/task-threads";
import { threadCards, type CardState } from "../../contracts/workflow-cards";

const CUT_TITLE = "Read the docs \uD83D";

function workspace(sessions: readonly (readonly [string, string])[]): WorkspaceRecord {
  return {
    id: "wt",
    name: "task",
    path: "/repo/.worktrees/task",
    kind: "worktree",
    rootWorkspaceId: "project",
    usesOpenSpec: true,
    sessions: sessions.map(([id, title]) => ({
      id,
      title,
      updatedAt: "2026-07-31T08:00:00.000Z",
      preview: "",
      status: "idle",
    })),
  } as unknown as WorkspaceRecord;
}

function link(child: string, extra: Partial<ChildThreadLink> = {}): ChildThreadLink {
  return {
    id: `lead-${child}`,
    parentWorkspaceId: "wt",
    parentSessionId: "lead",
    childWorkspaceId: "wt",
    childSessionId: child,
    title: child,
    status: "running",
    ...extra,
  };
}

const state = {
  workflows: [],
  workspaces: [
    workspace([
      ["lead", "Task"],
      ["implementer", "Implementer"],
      ["helper", CUT_TITLE],
    ]),
  ],
  childThreadLinks: [link("helper"), link("implementer", { role: "implementer" })],
  sessionExtensionUiBySession: {
    "wt:helper": {
      statuses: [],
      widgets: [],
      // A text prompt: a choice would go to the lead's agent and show no copy.
      pendingDialogs: [{ kind: "input", requestId: "one", title: "Which?" }],
    },
  },
} as unknown as CardState;

const lead = { workspaceId: "wt", sessionId: "lead" };

test("a title cut inside an emoji keeps task pills, read-only routing and card labels", () => {
  expect(readOnlyEntryOf(state, { workspaceId: "wt", sessionId: "implementer" })).toEqual({
    kind: "lead",
    thread: lead,
  });
  expect(taskThreadsOf(state, lead)?.map((entry) => entry.sessionId)).toEqual([
    "lead",
    "implementer",
    "helper",
  ]);
  expect(threadCards(state, lead).map((card) => [card.owner.sessionId, card.from])).toEqual([
    ["helper", CUT_TITLE],
  ]);
});

test("facts that do not parse throw", () => {
  expect(() => new ThreadTree('{"workspaces":[{"id":"\\ud800"}]}')).toThrow(
    /ThreadTree: the facts do not parse/,
  );
});
