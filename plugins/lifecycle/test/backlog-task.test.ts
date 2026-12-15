import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { writeState, type TaskState } from "../src/state.ts";

function worktree(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-backlog-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(dir, "init", "-q", "-b", "main");
  mkdirSync(join(dir, "openspec"));
  writeFileSync(join(dir, "openspec", "config.yaml"), "schema: spec-driven\n");
  git(dir, "add", ".");
  git(dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "init");
  const wt = `${dir}-wt`;
  git(dir, "worktree", "add", "-q", wt, "-b", "pi/task");
  return wt;
}

type Handler = (event: unknown, ctx: unknown) => Promise<unknown>;
type Tool = {
  execute: (
    id: string,
    params: unknown,
    signal: undefined,
    onUpdate: undefined,
    ctx: unknown,
  ) => Promise<{
    content: { text: string }[];
  }>;
};

function load(cwd: string) {
  const handlers = new Map<string, Handler>();
  const tools = new Map<string, Tool>();
  const session = { name: undefined as string | undefined };
  const pi = new Proxy(
    {
      on: (event: string, handler: Handler) => handlers.set(event, handler),
      registerTool: (tool: Tool & { name: string }) => tools.set(tool.name, tool),
      setSessionName: (name: string) => {
        session.name = name;
      },
      events: { on: () => () => {}, emit: () => true },
      getSessionName: () => session.name,
      setModel: async () => true,
    },
    {
      get: (target, prop) => (prop in target ? (target as never)[prop] : () => undefined),
    },
  );
  lifecycle(pi as never);
  const ctx = {
    cwd,
    hasUI: true,
    ui: {
      select: async (_title: string, options: string[]) => options[0],
      setStatus: () => undefined,
      notify: () => undefined,
    },
    sessionManager: { getEntries: () => [], getSessionId: () => "s" },
    modelRegistry: { find: () => ({}) },
  };
  return {
    session,
    async firstMessage(text: string) {
      await handlers.get("input")!({ text }, ctx);
    },
    async setStage(params: Record<string, unknown>): Promise<string> {
      const result = await tools.get("set_stage")!.execute("id", params, undefined, undefined, ctx);
      return result.content.map((c) => c.text).join("\n");
    },
  };
}

function stateFile(wt: string): string {
  return readFileSync(join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), "utf8");
}

function state(wt: string): TaskState {
  return JSON.parse(stateFile(wt)) as TaskState;
}

async function lead(wt: string) {
  const app = load(wt);
  await app.firstMessage("Let's fix the pnpm check.");
  return app;
}

test("set_stage records the backlog task and puts its id in the lead's title", async () => {
  const wt = worktree();
  const app = await lead(wt);
  const reply = await app.setStage({
    stage: "discuss",
    task_name: "Fix pnpm check on jk",
    backlog_task: "task-77",
  });
  assert.match(reply, /Stage is now discuss/);
  assert.equal(state(wt).backlogTask, "TASK-77");
  assert.equal(app.session.name, "[Discuss] TASK-77: Fix pnpm check on jk");
});

test("set_stage accepts a subtask id", async () => {
  const wt = worktree();
  const app = await lead(wt);
  await app.setStage({ stage: "discuss", task_name: "Fix x", backlog_task: "TASK-87.1" });
  assert.equal(state(wt).backlogTask, "TASK-87.1");
  assert.ok(app.session.name?.includes("TASK-87.1: "), app.session.name);
});

test("set_stage refuses a malformed backlog task id", async () => {
  const wt = worktree();
  const app = await lead(wt);
  await app.setStage({ stage: "discuss", task_name: "Fix pnpm check on jk" });
  const before = stateFile(wt);
  const nameBefore = app.session.name;
  assert.equal(nameBefore, "[Discuss] Fix pnpm check on jk");
  for (const bad of ["77", "fix it", "TASK-"]) {
    const reply = await app.setStage({ stage: "discuss", backlog_task: bad });
    assert.match(reply, /<PREFIX>-<number>/, bad);
    assert.equal(stateFile(wt), before, bad);
    assert.equal(app.session.name, nameBefore, bad);
  }
});

test("a recorded backlog task stays when later set_stage calls omit it", async () => {
  const wt = worktree();
  const app = await lead(wt);
  await app.setStage({ stage: "discuss", task_name: "Fix x", backlog_task: "TASK-77" });
  const reply = await app.setStage({ stage: "design", understanding: "U", change: "fix-x" });
  assert.match(reply, /Stage is now design/);
  assert.equal(state(wt).backlogTask, "TASK-77");
  assert.equal(app.session.name, "[Design] TASK-77: Fix x");
});

test("a lead with no backlog task keeps the plain stage title", async () => {
  const wt = worktree();
  const app = await lead(wt);
  await app.setStage({ stage: "discuss", task_name: "Fix pnpm check on jk" });
  assert.equal("backlogTask" in state(wt), false);
  assert.equal(app.session.name, "[Discuss] Fix pnpm check on jk");
});

test("a worker started in a task with a backlog task gets the id in its title", async () => {
  const wt = worktree();
  writeState(wt, { stage: "build", taskName: "Fix pnpm check on jk", backlogTask: "TASK-77" });
  const app = load(wt);
  await app.firstMessage("Role: implementer | Effort: low | Task: Fix pnpm check on jk");
  assert.equal(app.session.name, "Implementer: TASK-77: Fix pnpm check on jk");
});

test("a worker started in a task without a backlog task keeps the plain title", async () => {
  const wt = worktree();
  writeState(wt, { stage: "build", taskName: "Fix pnpm check on jk" });
  const app = load(wt);
  await app.firstMessage("Role: implementer | Effort: low | Task: Fix pnpm check on jk");
  assert.equal(app.session.name, "Implementer: Fix pnpm check on jk");
});
