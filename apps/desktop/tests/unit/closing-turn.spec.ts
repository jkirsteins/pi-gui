import { expect, test } from "@playwright/test";
import {
  ClosingTurns,
  closingNotice,
  type ClosingTurnHost,
} from "../../electron/workspace/closing-turn";

const ref = { workspaceId: "w", sessionId: "s" };

function rig(overrides: Partial<ClosingTurnHost> = {}) {
  const sent: string[] = [];
  const stopped: string[] = [];
  let running = false;
  const host: ClosingTurnHost = {
    taskFoldersOf: () => ["/d/worktrees/p/a", "/d/scratch/p/a"],
    canStartTurn: () => true,
    isRunning: () => running,
    deliver: async (_ref, text) => {
      sent.push(text);
    },
    stopRun: async (target) => {
      stopped.push(target.sessionId);
    },
    ...overrides,
  };
  return { host, sent, stopped, setRunning: (value: boolean) => (running = value) };
}

test("the closing message names the folders and the time the thread has", () => {
  const text = closingNotice(["/d/worktrees/p/a", "/d/scratch/p/a"], 180_000);
  expect(text).toContain("- /d/worktrees/p/a\n- /d/scratch/p/a\n");
  expect(text).toContain("You have about 3 minutes.");
  expect(text).toContain("Touch a thing only when you can tie it to this task's folders");
  expect(closingNotice(["/x"], 20_000)).toContain("You have about 1 minute.");
});

test("the closing turn ends when the thread's run ends", async () => {
  const { host, sent, stopped } = rig();
  const turns = new ClosingTurns(host, 60_000);
  let done = false;
  const run = turns.run(ref).then(() => (done = true));
  await Promise.resolve();
  expect(sent).toHaveLength(1);
  turns.noteStatus(ref, "running");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(done).toBe(false);
  turns.noteStatus(ref, "idle");
  await run;
  expect(stopped).toEqual([]);
});

test("a status from before the run started does not end the closing turn", async () => {
  const { host } = rig();
  const turns = new ClosingTurns(host, 60_000);
  let done = false;
  const run = turns.run(ref).then(() => (done = true));
  await Promise.resolve();
  turns.noteStatus(ref, "idle");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(done).toBe(false);
  turns.noteStatus(ref, "running");
  turns.noteStatus(ref, "idle");
  await run;
});

test("a closing turn that is too slow is stopped and the archive goes on", async () => {
  const { host, stopped, setRunning } = rig();
  const turns = new ClosingTurns(host, 30);
  const run = turns.run(ref);
  setRunning(true);
  turns.noteStatus(ref, "running");
  await run;
  expect(stopped).toEqual(["s"]);
});

test("a thread without task folders, a paused thread and a running thread get no closing turn", async () => {
  for (const overrides of [
    { taskFoldersOf: () => [] },
    { canStartTurn: () => false },
    { isRunning: () => true },
  ] satisfies Partial<ClosingTurnHost>[]) {
    const { host, sent } = rig(overrides);
    await new ClosingTurns(host, 60_000, 150).run(ref);
    expect(sent).toEqual([]);
  }
});

test("a thread whose run was just stopped gets its closing turn once it shows as idle", async () => {
  const { host, sent, setRunning } = rig();
  setRunning(true);
  const turns = new ClosingTurns(host, 60_000, 2_000);
  const run = turns.run(ref);
  setTimeout(() => setRunning(false), 150);
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(sent).toHaveLength(1);
  turns.noteStatus(ref, "running");
  turns.noteStatus(ref, "idle");
  await run;
});

test("a turn that never starts ends the wait after a moment, not at the time limit", async () => {
  const { host, stopped } = rig();
  const began = Date.now();
  await new ClosingTurns(host, 60_000, 100).run(ref);
  expect(Date.now() - began).toBeLessThan(5_000);
  expect(stopped).toEqual([]);
});

test("a message that cannot be sent does not stop the archive", async () => {
  const { host, stopped } = rig({
    deliver: async () => {
      throw new Error("no model");
    },
  });
  await new ClosingTurns(host, 60_000).run(ref);
  expect(stopped).toEqual([]);
});

test("a thread gets one closing turn, however often its archive is asked for", async () => {
  const { host, sent } = rig();
  const turns = new ClosingTurns(host, 60_000);
  const first = turns.run(ref);
  const second = turns.run(ref);
  turns.noteStatus(ref, "running");
  turns.noteStatus(ref, "idle");
  await Promise.all([first, second]);
  await turns.run(ref);
  expect(sent).toHaveLength(1);
});

test("a thread that got no message can still get its closing turn later", async () => {
  let paused = true;
  const { host, sent } = rig({ canStartTurn: () => !paused });
  const turns = new ClosingTurns(host, 60_000);
  await turns.run(ref);
  expect(sent).toEqual([]);
  paused = false;
  const run = turns.run(ref);
  turns.noteStatus(ref, "running");
  turns.noteStatus(ref, "idle");
  await run;
  expect(sent).toHaveLength(1);
});

test("begin starts the turn behind the caller and says when there is nothing to wait for", async () => {
  const { host, sent } = rig();
  const turns = new ClosingTurns(host, 60_000);
  expect(turns.begin(ref)).toBe(true);
  expect(turns.begin(ref)).toBe(true);
  await Promise.resolve();
  expect(sent).toHaveLength(1);
  turns.noteStatus(ref, "running");
  turns.noteStatus(ref, "idle");
  await turns.run(ref);
  expect(turns.begin(ref)).toBe(false);
  expect(sent).toHaveLength(1);

  const none = rig({ taskFoldersOf: () => [] });
  expect(new ClosingTurns(none.host, 60_000).begin(ref)).toBe(false);
  const paused = rig({ canStartTurn: () => false });
  expect(new ClosingTurns(paused.host, 60_000).begin(ref)).toBe(false);
  expect(paused.sent).toEqual([]);
});
