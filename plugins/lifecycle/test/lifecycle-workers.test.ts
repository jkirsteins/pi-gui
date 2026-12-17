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
import { readWorkers, writeWorkers } from "../src/workers.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;
type Verdict = { block?: boolean; reason?: string } | undefined;

const IMPLEMENTER = "Role: implementer | Effort: medium | Task: demo\nDo the work.";
const REVIEWER = "Role: reviewer | Task: demo\nReview it.";
const BABYSITTER = "Role: babysitter | Task: demo\nWatch it.";

function taskWorktree(): { main: string; wt: string } {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-workers-")));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: main, stdio: "pipe" });
  git("init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  mkdirSync(join(main, "openspec"), { recursive: true });
  writeFileSync(join(main, "openspec", "config.yaml"), "schema: x\n");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git("worktree", "add", "-q", wt, "-b", "pi/demo");
  writeState(wt, { stage: "build", taskName: "demo" });
  return { main, wt };
}

/** Loads the plugin into a fake pi for one thread. */
async function threadIn(cwd: string, sessionId: string) {
  const handlers = new Map<string, Handler[]>();
  const taskStates: string[] = [];
  const calls = { setModel: 0, setThinkingLevel: 0, setSessionName: 0 };
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    getSessionName: () => undefined,
    setSessionName: () => void calls.setSessionName++,
    setModel: async () => void calls.setModel++ || true,
    setThinkingLevel: () => void calls.setThinkingLevel++,
    appendEntry: () => {},
    sendMessage: (message: { customType?: string; content?: string }) => {
      if (message.customType === "lifecycle-task-state") taskStates.push(message.content ?? "");
    },
    registerTool: () => {},
    registerFlag: () => {},
    getThinkingLevel: () => "medium",
    getFlag: () => undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    events: { on: () => () => {}, emit: () => {} },
  };
  const ctx = {
    cwd,
    hasUI: false,
    model: { provider: "p", id: "m" },
    thinkingLevel: "medium",
    modelRegistry: { find: () => ({}) },
    sessionManager: {
      getEntries: () => [],
      getSessionId: () => sessionId,
      buildSessionProjection: () => ({ messages: [] }),
    },
  };
  lifecycle(fakePi as never);
  const fire = async (name: string, event: unknown) => {
    let result: unknown;
    for (const handler of handlers.get(name) ?? []) {
      result = (await handler(event, ctx)) ?? result;
    }
    return result;
  };
  await fire("session_start", {});
  let counter = 0;
  const thread = {
    calls,
    /** A create_child_thread call. Returns the verdict and a function that answers it. */
    async create(prompt: string, toolCallId = `c${++counter}`) {
      const input = { prompt };
      const verdict = (await fire("tool_call", {
        type: "tool_call",
        toolCallId,
        toolName: "create_child_thread",
        input,
      })) as Verdict;
      return {
        verdict,
        input,
        async answer(details: unknown, isError = false) {
          await fire("tool_result", {
            type: "tool_result",
            toolCallId,
            toolName: "create_child_thread",
            input: { prompt },
            details,
            isError,
            content: [],
          });
          await fire("tool_execution_end", { type: "tool_execution_end", toolCallId });
        },
      };
    },
    /** A create_child_thread call that succeeds. */
    async created(prompt: string, id: string) {
      const call = await thread.create(prompt);
      if (!call.verdict?.block) {
        await call.answer({ childSessionId: `sess-${id}`, childThreadId: `thr-${id}` });
      }
      return call.verdict;
    },
    async send(threadId: string, details: unknown) {
      const toolCallId = `s${++counter}`;
      await fire("tool_result", {
        type: "tool_result",
        toolCallId,
        toolName: "send_message_to_thread",
        input: { thread_id: threadId, message: "more" },
        details,
        isError: false,
        content: [],
      });
    },
    async tool(toolName: string, input: unknown): Promise<Verdict> {
      return (await fire("tool_call", {
        type: "tool_call",
        toolCallId: `t${++counter}`,
        toolName,
        input,
      })) as Verdict;
    },
    input: (text: string) => fire("input", { type: "input", text, source: "interactive" }),
    async taskState(): Promise<string> {
      await fire("before_agent_start", { type: "before_agent_start", systemPrompt: "BASE" });
      return taskStates.at(-1) ?? "";
    },
    async systemPrompt(): Promise<string> {
      const result = (await fire("before_agent_start", {
        type: "before_agent_start",
        systemPrompt: "BASE",
      })) as { systemPrompt: string };
      return result.systemPrompt;
    },
  };
  return thread;
}

test("the first brief for a role creates the thread and records it", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  const call = await lead.create(IMPLEMENTER);
  assert.equal(call.verdict, undefined);
  await call.answer({ childSessionId: "sess-1", childThreadId: "thr-1" });
  const worker = readWorkers(wt).implementer;
  assert.equal(worker?.sessionId, "sess-1");
  assert.equal(worker?.threadId, "thr-1");
});

test("a failed create leaves the role free", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  const failed = await lead.create(IMPLEMENTER);
  assert.equal(failed.verdict, undefined);
  await failed.answer({ action: "create_child_thread", error: "no" }, true);
  assert.deepEqual(readWorkers(wt), {});
  assert.equal(await lead.created(IMPLEMENTER, "2"), undefined);
  assert.equal(readWorkers(wt).implementer?.sessionId, "sess-2");
});

test("a second brief for a role the task already has is blocked and names the existing thread", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "1"), undefined);
  const second = await lead.create(IMPLEMENTER);
  assert.equal(second.verdict?.block, true);
  assert.match(second.verdict?.reason ?? "", /sess-1/);
  assert.match(second.verdict?.reason ?? "", /send_message_to_thread/);
  assert.equal(readWorkers(wt).implementer?.sessionId, "sess-1");
});

test("different roles each get their own thread", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "i"), undefined);
  assert.equal(await lead.created(REVIEWER, "r"), undefined);
  assert.equal(await lead.created(BABYSITTER, "b"), undefined);
  const workers = readWorkers(wt);
  assert.equal(workers.implementer?.sessionId, "sess-i");
  assert.equal(workers.reviewer?.sessionId, "sess-r");
  assert.equal(workers.babysitter?.sessionId, "sess-b");
});

test("a babysitter cannot start a second implementer", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "lead-made"), undefined);
  const babysitter = await threadIn(wt, "babysitter");
  const call = await babysitter.create(IMPLEMENTER);
  assert.equal(call.verdict?.block, true);
  assert.match(call.verdict?.reason ?? "", /sess-lead-made/);
});

test("two create calls for one role in one turn create one thread", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  const first = await lead.create(IMPLEMENTER, "p1");
  const second = await lead.create(IMPLEMENTER, "p2");
  assert.equal(first.verdict, undefined);
  assert.equal(second.verdict?.block, true);
  await first.answer({ childSessionId: "sess-p1", childThreadId: "thr-p1" });
  assert.equal(readWorkers(wt).implementer?.sessionId, "sess-p1");
  const third = await lead.create(IMPLEMENTER);
  assert.equal(third.verdict?.block, true);
});

test("replaying the Sidebar hierarchy sequence creates one implementer", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "1"), undefined);
  for (const n of [2, 3, 4]) {
    const call = await lead.create(IMPLEMENTER);
    assert.equal(call.verdict?.block, true, `call ${n}`);
  }
  assert.equal(readWorkers(wt).implementer?.sessionId, "sess-1");
  assert.deepEqual(Object.keys(readWorkers(wt)), ["implementer"]);
});

test("any thread in a task may start helper threads without a brief", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  await lead.input("Fix the flaky test");
  assert.match(await lead.systemPrompt(), /# Your role: task lead/);
  const impl = await threadIn(wt, "impl");
  await impl.input(IMPLEMENTER);
  assert.match(await impl.systemPrompt(), /# Your role: implementer/);
  const calls = [
    await lead.create("Look into the flaky test"),
    await lead.create("Look into the flaky test"),
    await impl.create("Look into the flaky test"),
  ];
  for (const call of calls) {
    assert.equal(call.verdict, undefined);
    assert.equal(call.input.prompt, "Look into the flaky test");
  }
});

test("a helper thread is not recorded and reserves no role", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  await lead.input("Fix the flaky test");
  assert.match(await lead.systemPrompt(), /# Your role: task lead/);
  const helper = await lead.create("Look into the flaky test");
  assert.equal(helper.verdict, undefined);
  await helper.answer({ childSessionId: "sess-h", childThreadId: "thr-h" });
  assert.equal(
    existsSync(join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json")),
    false,
  );
  assert.equal((await lead.create(IMPLEMENTER)).verdict, undefined);
});

test("briefed workers keep their rules when helpers are allowed", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "1"), undefined);
  assert.equal(await lead.created("Look into the flaky test", "h"), undefined);
  const prompts = [
    "Role: implementer Task: demo\nGo.",
    "Role: wizard | Task: demo\nGo.",
    "Role: implementer | Effort: high | Task: demo\nGo.",
    "Role: lead | Task: demo\nGo.",
    IMPLEMENTER,
  ];
  const reasons = [
    /Brief header not understood/,
    /Unknown role/,
    /Reason:/,
    /already has its lead/,
    /sess-1/,
  ];
  for (const [i, prompt] of prompts.entries()) {
    const call = await lead.create(prompt);
    assert.equal(call.verdict?.block, true);
    assert.match(call.verdict?.reason ?? "", reasons[i]!);
  }
  const workers = readWorkers(wt);
  assert.deepEqual(Object.keys(workers), ["implementer"]);
  assert.equal(workers.implementer?.sessionId, "sess-1");
  assert.equal(workers.implementer?.threadId, "thr-1");
});

test("a child thread outside a task worktree is not checked", async () => {
  const { main } = taskWorktree();
  const seeded = { implementer: { sessionId: "sess-seed", threadId: "thr-seed", createdAt: "x" } };
  writeWorkers(main, seeded);
  const seededFile = readFileSync(
    join(main, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json"),
    "utf8",
  );
  const outside = await threadIn(main, "outside");
  const plain = await outside.create("Look into the flaky test");
  assert.equal(plain.verdict, undefined);
  await plain.answer({ childSessionId: "sess-plain", childThreadId: "thr-plain" });
  const call = await outside.create(IMPLEMENTER);
  assert.equal(call.verdict, undefined);
  await call.answer({ childSessionId: "sess-out", childThreadId: "thr-out" });
  const bad = await outside.create("Role: wizard | Task: demo\nGo.");
  assert.equal(bad.verdict, undefined);
  assert.equal(
    readFileSync(join(main, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json"), "utf8"),
    seededFile,
  );
  assert.deepEqual(readWorkers(main), seeded);
});

test("a bad brief is refused before the child thread exists", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  const unknown = await lead.create("Role: wizard | Task: demo\nGo.");
  const noReason = await lead.create("Role: implementer | Effort: high | Task: demo\nGo.");
  const asLead = await lead.create("Role: lead | Task: demo\nGo.");
  assert.equal(unknown.verdict?.block, true);
  assert.match(unknown.verdict?.reason ?? "", /Unknown role "wizard"/);
  assert.equal(noReason.verdict?.block, true);
  assert.match(noReason.verdict?.reason ?? "", /above the implementer default/);
  assert.equal(asLead.verdict?.block, true);
  assert.match(asLead.verdict?.reason ?? "", /already has its lead/);
  assert.deepEqual(readWorkers(wt), {});
  assert.equal((await lead.create(IMPLEMENTER)).verdict, undefined);
});

test("the worker record is read back after a restart", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "1"), undefined);
  const restarted = await threadIn(wt, "lead");
  const call = await restarted.create(IMPLEMENTER);
  assert.equal(call.verdict?.block, true);
  assert.match(call.verdict?.reason ?? "", /sess-1/);
});

test("the Task state section lists the task's workers", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  await lead.input("Let us build a thing.");
  assert.equal(await lead.created(IMPLEMENTER, "i"), undefined);
  assert.equal(await lead.created(REVIEWER, "r"), undefined);
  const prompt = await lead.taskState();
  assert.match(prompt, /^\s*- implementer: session id sess-i$/m);
  assert.match(prompt, /^\s*- reviewer: session id sess-r$/m);
});

test("the Task state section says when there are no workers", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  await lead.input("Let us build a thing.");
  assert.match(await lead.taskState(), /there are no worker threads yet/);
});

test("an unknown-thread error for a recorded worker frees its role", async () => {
  for (const key of ["sessionId", "threadId"] as const) {
    const { wt } = taskWorktree();
    const lead = await threadIn(wt, "lead");
    assert.equal(await lead.created(IMPLEMENTER, "1"), undefined);
    const id = key === "sessionId" ? "sess-1" : " thr-1 ";
    await lead.send(id, { error: `Unknown thread: ${id.trim()}` });
    assert.deepEqual(readWorkers(wt), {}, key);
    assert.equal(await lead.created(IMPLEMENTER, "2"), undefined);
    assert.equal(readWorkers(wt).implementer?.sessionId, "sess-2");
  }
});

test("a delivery result that is not an unknown recorded worker keeps the record", async () => {
  const { wt } = taskWorktree();
  const lead = await threadIn(wt, "lead");
  assert.equal(await lead.created(IMPLEMENTER, "1"), undefined);
  await lead.send("sess-1", { action: "send_message_to_thread", deliveryStatus: "sent" });
  await lead.send("sess-1", { error: "Delivery failed: session is running" });
  await lead.send("someone-else", { error: "Unknown thread: someone-else" });
  assert.equal(readWorkers(wt).implementer?.sessionId, "sess-1");
  assert.equal((await lead.create(IMPLEMENTER)).verdict?.block, true);
});

test("a worker that gets a second brief keeps its role, model and title", async () => {
  const { wt } = taskWorktree();
  const worker = await threadIn(wt, "worker");
  await worker.input(IMPLEMENTER);
  assert.deepEqual(worker.calls, { setModel: 1, setThinkingLevel: 1, setSessionName: 1 });
  await worker.input(REVIEWER);
  assert.deepEqual(worker.calls, { setModel: 1, setThinkingLevel: 1, setSessionName: 1 });
  assert.match(await worker.systemPrompt(), /Your role: implementer/i);
});

test("an implementer brief in review replaces the recorded implementer, and only once per turn", async () => {
  const { readFileSync } = await import("node:fs");
  const { createDecision } = await import("../src/workers.ts");
  const table = JSON.parse(
    readFileSync(new URL("../roles.json", import.meta.url), "utf8"),
  ) as Parameters<typeof createDecision>[3];
  const old = { sessionId: "s1", threadId: "t1", createdAt: "now" };
  assert.deepEqual(createDecision({ implementer: old }, [], IMPLEMENTER, table, "review"), {
    kind: "replace",
    role: "implementer",
    old,
  });
  assert.equal(
    createDecision({ implementer: old }, ["implementer"], IMPLEMENTER, table, "review").kind,
    "block",
  );
  assert.equal(createDecision({ implementer: old }, [], IMPLEMENTER, table, "build").kind, "block");
  assert.equal(createDecision({ implementer: old }, [], REVIEWER, table, "review").kind, "allow");
});
