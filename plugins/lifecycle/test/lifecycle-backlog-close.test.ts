import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { readState, writeState } from "../src/state.ts";

const VIEW = "mcp__backlog__task_view";
const EDIT = "mcp__backlog__task_edit";
const viewText = "Task TASK-77 - Thing\n\nStatus: \u25CB To Do\n";

async function setup(backlogTask?: string) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-bclose-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  mkdirSync(join(main, "backlog"));
  writeFileSync(join(main, "backlog", "config.yml"), "project_name: x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/drop");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, {
    stage: "monitor",
    taskName: "drop it",
    ...(backlogTask ? { backlogTask } : {}),
  });

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho '{"state":"MERGED","number":65,"url":"https://example.invalid/pull/65"}'\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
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
    events: { on: () => () => {}, emit: () => {} },
  };
  const executed: { name: string; args: unknown }[] = [];
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
      ],
      getSessionId: () => "lead-1",
    },
    ui: { select: async () => "Done, keep open" },
    tools: [{ name: VIEW }, { name: EDIT }],
    executeTool: async (tool: string, args: unknown) => {
      executed.push({ name: tool, args });
      return tool === VIEW
        ? { isError: false, result: { content: [{ type: "text", text: viewText }] } }
        : { isError: true, result: { content: [{ type: "text", text: "edit failed" }] } };
    },
  };
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  const call = async (params: Record<string, unknown>): Promise<string> => {
    const result = (await tools
      .get("set_stage")
      ?.execute("c", params, new AbortController().signal, undefined, ctx)) as {
      content: { text: string }[];
    };
    return result.content.map((c) => c.text).join("\n");
  };
  return { wt, call, executed, done: () => void (process.env.PATH = oldPath) };
}

test("set_stage done still ends the task when the backlog task cannot be updated", async () => {
  const t = await setup("TASK-77");
  try {
    const reply = await t.call({ stage: "done", summary: "Merged." });
    assert.equal(readState(t.wt)?.stage, "done");
    assert.match(reply, /Stage is now done\./);
    assert.match(reply, /^Backlog task TASK-77: skipped,/m);
    assert.deepEqual(
      t.executed.map((c) => c.name),
      [VIEW, EDIT],
    );
  } finally {
    t.done();
  }
});

test("set_stage done with no linked backlog task calls no backlog tool", async () => {
  const t = await setup();
  try {
    const reply = await t.call({ stage: "done", summary: "Merged." });
    assert.equal(readState(t.wt)?.stage, "done");
    assert.deepEqual(t.executed, []);
    assert.match(reply, /No backlog task is linked, so no backlog task was changed\./);
  } finally {
    t.done();
  }
});
