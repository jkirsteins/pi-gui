import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { readState, writeState, type TaskState } from "../src/state.ts";
import { signalsTaskDone, TASK_DONE_EVENT } from "../src/task-done.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;
type Tool = { name: string; execute: (...args: unknown[]) => Promise<unknown> };

function taskWorktree(state: TaskState): string {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-done-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  mkdirSync(join(main, "openspec"), { recursive: true });
  writeFileSync(join(main, "openspec", "config.yaml"), "schema: x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  writeState(wt, state);
  return wt;
}

/** One thread with the plugin loaded; records what it emits on pi's event bus. */
async function thread(cwd: string, role: string, sessionId: string) {
  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, Tool>();
  const emitted: { event: string; data: unknown }[] = [];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    getSessionName: () => undefined,
    setSessionName: () => {},
    appendEntry: () => {},
    registerTool: (tool: Tool) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    events: {
      on: () => () => {},
      emit: (event: string, data: unknown) => {
        if (event === TASK_DONE_EVENT) emitted.push({ event, data });
      },
    },
  };
  const entries = [
    { type: "custom", customType: "lifecycle-role", data: { kind: "role", role, task: "ship it" } },
  ];
  const ctx = {
    cwd,
    hasUI: false,
    ui: { select: async () => "Done, keep open" },
    sessionManager: { getEntries: () => entries, getSessionId: () => sessionId },
  };
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  const setStage = async (stage: string) => {
    const result = (await tools
      .get("set_stage")!
      .execute(
        "call",
        stage === "monitor" || stage === "done" ? { stage, summary: "Merged." } : { stage },
        undefined,
        undefined,
        ctx,
      )) as {
      content: { text: string }[];
    };
    return result.content[0]?.text ?? "";
  };
  return { setStage, emitted };
}

test("only a lead entering done signals the app to stand the task down", async () => {
  const lead = { kind: "role", role: "lead" } as const;
  assert.equal(signalsTaskDone(lead, "monitor", "done"), true);
  assert.equal(signalsTaskDone(lead, "done", "done"), false);
  assert.equal(signalsTaskDone(lead, "review", "monitor"), false);
  assert.equal(signalsTaskDone({ kind: "role", role: "implementer" }, "monitor", "done"), false);
  assert.equal(signalsTaskDone({ kind: "none" }, "monitor", "done"), false);

  // gh says the pull request is merged, so the gate into done passes.
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  writeFileSync(join(bin, "gh"), `#!/bin/sh\necho '{"state":"MERGED"}'\n`);
  chmodSync(join(bin, "gh"), 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    const wt = taskWorktree({ stage: "monitor", taskName: "ship it" });
    const leadThread = await thread(wt, "lead", "lead-1");
    assert.match(await leadThread.setStage("done"), /Stage is now done/);
    assert.deepEqual(leadThread.emitted, [
      { event: TASK_DONE_EVENT, data: { sessionId: "lead-1" } },
    ]);
    assert.equal(TASK_DONE_EVENT, "pi-gui:task-done");
    assert.match(await leadThread.setStage("done"), /Stage is now done/);
    assert.equal(leadThread.emitted.length, 1);

    const worker = await thread(
      taskWorktree({ stage: "monitor", taskName: "ship it" }),
      "implementer",
      "w-1",
    );
    assert.match(await worker.setStage("done"), /Only the task lead/);
    assert.deepEqual(worker.emitted, []);

    const other = taskWorktree({ stage: "monitor", taskName: "ship it" });
    const backwards = await thread(other, "lead", "lead-2");
    assert.match(await backwards.setStage("review"), /Stage is now review/);
    assert.equal(readState(other)?.stage, "review");
    assert.deepEqual(backwards.emitted, []);
  } finally {
    process.env.PATH = oldPath;
  }
});
