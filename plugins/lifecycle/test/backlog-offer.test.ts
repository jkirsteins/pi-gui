import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import type { TaskState } from "../src/state.ts";

function worktree(withBacklog = true): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-backlog-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(dir, "init", "-q", "-b", "main");
  mkdirSync(join(dir, "openspec"));
  writeFileSync(join(dir, "openspec", "config.yaml"), "schema: spec-driven\n");
  if (withBacklog) {
    mkdirSync(join(dir, "backlog"));
    writeFileSync(join(dir, "backlog", "config.yml"), "project_name: t\n");
  }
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

function load(cwd: string, answers: (string | undefined)[] = []) {
  const cards: { title: string; options: string[] }[] = [];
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
      events: { emit: () => true },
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
      select: async (title: string, options: string[]) => {
        cards.push({ title, options });
        return answers.shift();
      },
      setStatus: () => undefined,
      notify: () => undefined,
    },
    sessionManager: { getEntries: () => [], getSessionId: () => "s" },
    modelRegistry: { find: () => ({}) },
  };
  return {
    cards,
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
  return readFileSync(join(wt, ".pi", "task", "state.json"), "utf8");
}

function state(wt: string): TaskState {
  return JSON.parse(stateFile(wt)) as TaskState;
}

const FILE = "File a backlog task";
const SKIP = "Continue without one";

async function lead(wt: string, answers: (string | undefined)[]) {
  const app = load(wt, answers);
  await app.firstMessage("Let's fix the pnpm check.");
  await app.setStage({ stage: "discuss", task_name: "Fix pnpm check" });
  return app;
}

test("choosing to file a backlog task keeps the stage at discuss", async () => {
  const wt = worktree();
  const app = await lead(wt, [FILE]);
  const before = stateFile(wt);
  const reply = await app.setStage({ stage: "design", change: "fix-x" });
  assert.equal(app.cards.length, 1);
  assert.equal(app.cards[0].title.split("\n")[0], 'File a backlog task for "Fix pnpm check"?');
  assert.deepEqual(app.cards[0].options, [FILE, SKIP]);
  assert.match(reply, /Stage stays discuss/);
  for (const word of ["task_create", "dependencies", "Related tasks:", "backlog_task"])
    assert.ok(reply.includes(word), word);
  assert.equal(stateFile(wt), before);
  assert.equal(state(wt).stage, "discuss");
});

test("declining the backlog task moves to design and is not asked again", async () => {
  const wt = worktree();
  const app = await lead(wt, [SKIP]);
  assert.match(await app.setStage({ stage: "design", change: "fix-x" }), /Stage is now design/);
  assert.equal(state(wt).backlogOffer, "declined");
  assert.match(await app.setStage({ stage: "discuss" }), /Stage is now discuss/);
  assert.match(await app.setStage({ stage: "design" }), /Stage is now design/);
  assert.equal(app.cards.length, 1);
});

test("closing the backlog task card keeps the stage at discuss", async () => {
  const wt = worktree();
  const app = await lead(wt, [undefined]);
  const before = stateFile(wt);
  const reply = await app.setStage({ stage: "design", change: "fix-x" });
  assert.match(reply, /Stage stays discuss/);
  assert.match(reply, /following|wait/);
  assert.equal(stateFile(wt), before);
});

test("no backlog task card when a task is passed, recorded, or the task ends", async () => {
  const passed = await lead(worktree(), []);
  assert.match(
    await passed.setStage({ stage: "design", change: "fix-x", backlog_task: "TASK-77" }),
    /Stage is now design/,
  );
  assert.equal(passed.cards.length, 0);

  const recordedWt = worktree();
  const recorded = await lead(recordedWt, []);
  await recorded.setStage({ stage: "discuss", backlog_task: "TASK-77" });
  assert.match(await recorded.setStage({ stage: "design", change: "fix-x" }), /Stage is now design/);
  assert.equal(recorded.cards.length, 0);

  const ending = await lead(worktree(), []);
  await ending.setStage({ stage: "done", outcome: "closed", reason: "dropped" });
  assert.equal(ending.cards.length, 0);
});

test("no backlog task card in a project without a backlog", async () => {
  const wt = worktree(false);
  const app = await lead(wt, []);
  assert.match(await app.setStage({ stage: "design", change: "fix-x" }), /Stage is now design/);
  assert.equal(app.cards.length, 0);
  assert.equal("backlogOffer" in state(wt), false);
});
