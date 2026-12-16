import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import type { Stage } from "../src/stages.ts";
import { planPath, writeState } from "../src/state.ts";

function worktree(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-roleguard-")));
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
type Block = { block?: boolean; reason?: string } | undefined;

function load(cwd: string) {
  const handlers = new Map<string, Handler>();
  const session = { name: undefined as string | undefined };
  const pi = new Proxy(
    {
      on: (event: string, handler: Handler) => handlers.set(event, handler),
      sendMessage: () => {},
      registerTool: () => undefined,
      setSessionName: (name: string) => {
        session.name = name;
      },
      getSessionName: () => session.name,
      setModel: async () => true,
      events: { on: () => () => {}, emit: () => true },
    },
    { get: (target, prop) => (prop in target ? (target as never)[prop] : () => undefined) },
  );
  lifecycle(pi as never);
  const ctx = {
    cwd,
    hasUI: false,
    sessionManager: {
      getEntries: () => [],
      getSessionId: () => "s",
      buildSessionProjection: () => ({ messages: [] }),
    },
    modelRegistry: { find: () => ({}) },
  };
  return {
    session,
    async firstMessage(text: string) {
      await handlers.get("input")!({ text }, ctx);
    },
    async tool(toolName: string, path: string): Promise<Block> {
      return (await handlers.get("tool_call")!({ toolName, input: { path } }, ctx)) as Block;
    },
    async systemPrompt(): Promise<string> {
      const r = (await handlers.get("before_agent_start")!({ systemPrompt: "base" }, ctx)) as
        { systemPrompt: string } | undefined;
      return r?.systemPrompt ?? "";
    },
  };
}

async function thread(first: string, stage: Stage, kind?: "plan") {
  const wt = worktree();
  writeState(wt, kind ? { stage, taskName: "x", kind } : { stage, taskName: "x", change: "x" });
  const app = load(wt);
  await app.firstMessage(first);
  return { wt, app };
}

test("a lead thread's edit and write calls are blocked with a reason naming who edits instead", async () => {
  const design = await thread("Let's fix the login bug.", "design");
  const a = await design.app.tool(
    "edit",
    join(design.wt, "openspec", "changes", "x", "proposal.md"),
  );
  assert.equal(a?.block, true);
  assert.match(a?.reason ?? "", /designer/i);
  assert.match(a?.reason ?? "", /implementer/i);
  const build = await thread("Let's fix the login bug.", "build");
  const b = await build.app.tool("write", join(build.wt, "src", "a.ts"));
  assert.equal(b?.block, true);
  assert.match(b?.reason ?? "", /designer/i);
  assert.match(b?.reason ?? "", /implementer/i);
});

test("a designer thread may edit the spec and is refused elsewhere in the worktree", async () => {
  const { wt, app } = await thread(
    "Role: designer | Effort: medium | Task: Fix x\n\nDesign it.",
    "design",
  );
  assert.equal(
    await app.tool("edit", join(wt, "openspec", "changes", "x", "proposal.md")),
    undefined,
  );
  const r = await app.tool("edit", join(wt, "src", "a.ts"));
  assert.equal(r?.block, true);
  assert.match(r?.reason ?? "", /openspec\//);
});

test("an implementer thread can edit code in build", async () => {
  const { wt, app } = await thread(
    "Role: implementer | Effort: low | Task: x\n\nBuild it.",
    "build",
  );
  assert.equal(await app.tool("edit", join(wt, "src", "a.ts")), undefined);
});

test("a designer brief makes a designer thread with the designer instructions", async () => {
  const { app } = await thread(
    "Role: designer | Effort: medium | Task: Fix x\n\nDesign it.",
    "design",
  );
  assert.equal(app.session.name, "Designer: Fix x");
  const prompt = await app.systemPrompt();
  assert.match(prompt, /# Your role: designer/);
  assert.doesNotMatch(prompt, /# Your role: task lead/);
});

test("a designer thread in a Plan task may write the plan file and is refused elsewhere", async () => {
  const { wt, app } = await thread(
    "Role: designer | Effort: medium | Task: Fix x\n\nDesign it.",
    "design",
    "plan",
  );
  assert.equal(await app.tool("write", planPath(wt)), undefined);
  const r = await app.tool("edit", join(wt, "src", "a.ts"));
  assert.equal(r?.block, true);
  assert.match(r?.reason ?? "", /openspec\//);
  assert.ok((r?.reason ?? "").includes(relative(wt, planPath(wt))));
});
