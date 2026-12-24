import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { writeState } from "../src/state.ts";

type Handler = (event: unknown, ctx: unknown) => Promise<unknown>;
type Verdict = { block?: boolean; reason?: string } | undefined;

const PROMPT = "Look into the flaky test";
const STATE = [".pi-gui", "bundled-plugins", "lifecycle", "state.json"];

async function helper(stage: "design" | "build") {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-helper-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/helper");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage, taskName: "x", change: "x" });

  const handlers = new Map<string, Handler>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const entries = [{ type: "message", message: { role: "user", content: PROMPT } }];
  const fakePi = {
    on: (event: string, handler: Handler) => handlers.set(event, handler),
    events: { on: () => () => {}, emit: () => {} },
    getSessionName: () => undefined,
    setSessionName: () => {},
    setModel: async () => true,
    setThinkingLevel: () => {},
    appendEntry: () => {},
    sendMessage: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: (flag: string) => (flag === "pi-gui-parent-session" ? "parent-1" : undefined),
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: {
      getEntries: () => entries,
      getSessionId: () => "s",
      buildSessionProjection: () => ({ messages: [] }),
    },
    modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) },
  };
  lifecycle(fakePi as never);
  await handlers.get("session_start")?.({}, ctx);
  await handlers.get("input")?.({ text: PROMPT }, ctx);
  let counter = 0;
  return {
    wt,
    toolCall: (toolName: string, input: unknown) =>
      handlers.get("tool_call")?.(
        { type: "tool_call", toolCallId: `t${++counter}`, toolName, input },
        ctx,
      ) as Promise<Verdict>,
    async runTool(name: string, params: unknown): Promise<string> {
      const result = (await tools.get(name)?.execute("t", params, undefined, undefined, ctx)) as {
        content: { text: string }[];
      };
      return result.content[0]?.text ?? "";
    },
    async systemPrompt(): Promise<string> {
      const result = (await handlers.get("before_agent_start")?.(
        { type: "before_agent_start", systemPrompt: "BASE", prompt: PROMPT, messageType: "user" },
        ctx,
      )) as { systemPrompt: string };
      return result.systemPrompt;
    },
  };
}

test("a helper thread cannot start child threads", async () => {
  const h = await helper("build");
  for (const prompt of ["Dig deeper", "Role: reviewer | Task: x\nReview."]) {
    const verdict = await h.toolCall("create_child_thread", { prompt });
    assert.equal(verdict?.block, true);
    assert.match(verdict?.reason ?? "", /helper/);
  }
  assert.equal(
    existsSync(join(h.wt, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json")),
    false,
  );
});

test("a helper thread cannot edit or write inside the worktree but can write outside it", async () => {
  for (const stage of ["design", "build"] as const) {
    const h = await helper(stage);
    for (const toolName of ["edit", "write"]) {
      for (const path of [
        join(h.wt, "src", "a.ts"),
        join(h.wt, "openspec", "changes", "x", "proposal.md"),
        join(h.wt, "backlog", "tasks", "t.md"),
      ]) {
        const verdict = await h.toolCall(toolName, { path });
        assert.equal(verdict?.block, true, `${stage} ${toolName} ${path}`);
        assert.match(verdict?.reason ?? "", /helper/);
        assert.match(verdict?.reason ?? "", /outside the worktree/);
      }
    }
    const scratch = join(mkdtempSync(join(tmpdir(), "helper-scratch-")), "notes.md");
    assert.equal(await h.toolCall("write", { path: scratch }), undefined);
  }
});

test("a helper thread cannot change the stage, amend the contract or switch the task kind", async () => {
  const h = await helper("build");
  const before = readFileSync(join(h.wt, ...STATE), "utf8");
  for (const [name, params] of [
    ["set_stage", { stage: "pr" }],
    ["amend_contract", { reason: "x" }],
    ["switch_task_kind", { kind: "plan", reason: "x" }],
  ] as const) {
    assert.match(await h.runTool(name, params), /Only the task lead/);
  }
  assert.equal(readFileSync(join(h.wt, ...STATE), "utf8"), before);
});

test("a helper turn gets the helper instructions and no brief problem", async () => {
  const h = await helper("build");
  const prompt = await h.systemPrompt();
  const text = readFileSync(new URL("../prompts/helper.md", import.meta.url), "utf8");
  assert.ok(prompt.includes(text.trim()));
  assert.ok(!prompt.includes("# Brief problem"));
  for (const phrase of [
    "Do what your parent thread asked",
    "Report back to your parent thread",
    "Change nothing in this task",
    "outside the worktree",
    "Do not start other threads",
  ])
    assert.ok(text.includes(phrase), phrase);
});
