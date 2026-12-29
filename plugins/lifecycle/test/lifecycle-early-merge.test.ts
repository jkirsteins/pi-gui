import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import type { Stage } from "../src/stages.ts";
import { readState, writeState, type TaskState } from "../src/state.ts";

const VIEW = "mcp__backlog__task_view";
const EDIT = "mcp__backlog__task_edit";

async function setUp(stage: Stage, prState: string, answer: string | null = "Done, keep open") {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-early-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  mkdirSync(join(main, "backlog"));
  writeFileSync(join(main, "backlog", "config.yml"), "project_name: x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/early");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage, taskName: "ship it", backlogTask: "TASK-77" });

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-early-gh-")));
  writeFileSync(
    join(bin, "gh"),
    prState === "none"
      ? `#!/bin/sh\necho 'no pull requests found for branch "pi/early"' >&2\nexit 1\n`
      : `#!/bin/sh\necho '{"state":"${prState}","number":21,"isDraft":true,"url":"https://example.invalid/pull/21"}'\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const emitted: { channel: string; data: unknown }[] = [];
  const titles: string[] = [];
  let name: string | undefined;
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    events: {
      on: () => () => {},
      emit: (channel: string, data: unknown) => emitted.push({ channel, data }),
    },
  };
  const executed: { name: string; args: Record<string, unknown> }[] = [];
  const ctx = {
    cwd: wt,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
      ],
      getSessionId: () => "lead-1",
    },
    ui: {
      select: async (title: string) => {
        titles.push(title);
        return answer ?? undefined;
      },
      setStatus: () => {},
    },
    tools: [{ name: VIEW }, { name: EDIT }],
    executeTool: async (tool: string, args: Record<string, unknown>) => {
      executed.push({ name: tool, args });
      return tool === VIEW
        ? { isError: false, result: { content: [{ type: "text", text: "Status: To Do\n" }] } }
        : { isError: false, result: { content: [{ type: "text", text: "ok" }] } };
    },
  };
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  const call = async (): Promise<string> => {
    const result = (await tools
      .get("set_stage")
      ?.execute(
        "c",
        { stage: "done", summary: "Merged early." },
        new AbortController().signal,
        undefined,
        ctx,
      )) as { content: { text: string }[] };
    return result.content.map((c) => c.text).join("\n");
  };
  return {
    wt,
    call,
    executed,
    emitted,
    titles,
    name: () => name,
    done: () => void (process.env.PATH = oldPath),
  };
}

test("a task in review or pr whose pull request is merged ends as merged", async () => {
  for (const stage of ["review", "pr"] as const) {
    const declined = await setUp(stage, "MERGED", null);
    try {
      const before = readState(declined.wt);
      const reply = await declined.call();
      assert.equal(declined.titles.length, 1, stage);
      assert.match(reply, /The user did not approve moving the task to done\./, stage);
      const { gateTries: _tries, ...after } = readState(declined.wt) ?? ({} as TaskState);
      assert.deepEqual(after, before, stage);
      assert.equal(declined.executed.length, 0, stage);
      assert.equal(
        declined.emitted.filter((e) => e.channel === "pi-gui:task-done").length,
        0,
        stage,
      );
    } finally {
      declined.done();
    }
    const t = await setUp(stage, "MERGED");
    try {
      const reply = await t.call();
      assert.equal(t.titles.length, 1, stage);
      assert.equal(t.titles[0]?.split("\n")[0], "PR #21 merged. Mark ship it done?", stage);
      const state = readState(t.wt);
      assert.equal(state?.stage, "done", stage);
      assert.equal(state?.outcome, undefined, stage);
      assert.equal(t.name(), "[Merged] TASK-77: ship it", stage);
      const edit = t.executed.find((c) => c.name === EDIT);
      assert.equal(edit?.args.id, "TASK-77", stage);
      assert.equal(edit?.args.status, "Done", stage);
      const events = t.emitted.filter((e) => e.channel === "pi-gui:task-done");
      assert.deepEqual(
        events.map((e) => e.data),
        [{ sessionId: "lead-1" }],
        stage,
      );
      assert.match(reply, /Stage is now done\./, stage);
    } finally {
      t.done();
    }
  }
});

test("a task in review whose pull request is not merged is still refused done", async () => {
  for (const prState of ["OPEN", "CLOSED", "none"]) {
    const t = await setUp("review", prState);
    try {
      const before = readState(t.wt);
      const reply = await t.call();
      assert.equal(reply, "Cannot go from review to done: the next stage is monitor.", prState);
      assert.equal(t.titles.length, 0, prState);
      assert.deepEqual(t.executed, [], prState);
      assert.equal(t.emitted.filter((e) => e.channel === "pi-gui:task-done").length, 0, prState);
      assert.deepEqual(readState(t.wt), before, prState);
    } finally {
      t.done();
    }
  }
});
