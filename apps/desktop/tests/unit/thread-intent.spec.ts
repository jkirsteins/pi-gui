import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { threadIntentOf } from "../../contracts/thread-intent";
import { readThreadIntent } from "../../electron/workbench/thread-intent";
import { session } from "./phone-fake-host";

test("each kind of thread gets its intent", () => {
  expect(threadIntentOf({ inTask: true, understanding: "U", firstMessage: "M" })).toEqual({
    kind: "understanding",
    text: "U",
  });
  expect(threadIntentOf({ inTask: true, firstMessage: "M" })).toEqual({
    kind: "unconfirmed",
    text: "M",
  });
  expect(threadIntentOf({ inTask: true })).toEqual({ kind: "empty" });
  expect(threadIntentOf({ inTask: false, firstMessage: "  M  " })).toEqual({
    kind: "message",
    text: "M",
  });
  expect(threadIntentOf({ inTask: false })).toEqual({ kind: "empty" });
});

function taskState(): DesktopAppState {
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      {
        id: "wt",
        name: "Task",
        path: "/tmp/task",
        lastOpenedAt: "2026-01-01T00:00:00.000Z",
        kind: "worktree",
        isGitRepository: true,
        usesOpenSpec: true,
        sessions: [session("lead", "[Design] Demo"), session("worker", "Designer")],
      },
    ],
    childThreadLinks: [
      {
        id: "l1",
        parentWorkspaceId: "wt",
        parentSessionId: "lead",
        childWorkspaceId: "wt",
        childSessionId: "worker",
      },
    ],
  } as DesktopAppState;
}

function user(text: string): TranscriptMessage {
  return { kind: "message", role: "user", text, createdAt: "2026-01-01T00:00:00.000Z", id: text };
}

test("a lead and its worker get the same intent", async () => {
  const transcripts: Record<string, TranscriptMessage[]> = {
    lead: [user("Lead first")],
    worker: [user("Worker first")],
  };
  let understanding: string | undefined = "Confirmed";
  const io = {
    transcript: async (ref: SessionRef) => transcripts[ref.sessionId],
    taskState: (path: string) => (path === "/tmp/task" ? { understanding } : undefined),
  };
  const state = taskState();
  const lead = await readThreadIntent(state, { workspaceId: "wt", sessionId: "lead" }, io);
  const worker = await readThreadIntent(state, { workspaceId: "wt", sessionId: "worker" }, io);
  expect(lead).toEqual({ kind: "understanding", text: "Confirmed" });
  expect(worker).toEqual(lead);
  understanding = undefined;
  expect(await readThreadIntent(state, { workspaceId: "wt", sessionId: "worker" }, io)).toEqual({
    kind: "unconfirmed",
    text: "Lead first",
  });
  expect(await readThreadIntent(state, { workspaceId: "nope", sessionId: "x" }, io)).toEqual({
    kind: "empty",
  });
});

test("only a lifecycle task state makes a thread a task thread", async () => {
  const transcripts: Record<string, TranscriptMessage[]> = {
    lead: [user("Lead first")],
    worker: [user("Worker first")],
  };
  const io = {
    transcript: async (ref: SessionRef) => transcripts[ref.sessionId],
    taskState: (path: string) =>
      path === "/tmp/task" ? { understanding: "Confirmed" } : undefined,
  };
  const plain = {
    ...taskState(),
    workspaces: taskState().workspaces.map((workspace) => ({ ...workspace, path: "/tmp/plain" })),
  };
  expect(await readThreadIntent(plain, { workspaceId: "wt", sessionId: "lead" }, io)).toEqual({
    kind: "message",
    text: "Lead first",
  });
  expect(await readThreadIntent(plain, { workspaceId: "wt", sessionId: "worker" }, io)).toEqual({
    kind: "message",
    text: "Worker first",
  });
  expect(
    await readThreadIntent(taskState(), { workspaceId: "wt", sessionId: "ghost" }, io),
  ).toEqual({ kind: "empty" });
});
