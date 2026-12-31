import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { mock, test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import type { Stage } from "../src/stages.ts";
import { readState, writeState } from "../src/state.ts";
import { answerScript, writeReplies } from "./support/checks.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;
type CommandHandler = (args: string, ctx: unknown) => Promise<void> | void;
type Tool = { execute: (...args: unknown[]) => Promise<{ content: { text: string }[] }> };

const tick = () => new Promise((resolve) => setImmediate(resolve));

const PR = JSON.stringify({
  number: 21,
  state: "OPEN",
  isDraft: false,
  mergeable: "MERGEABLE",
  statusCheckRollup: [{ status: "IN_PROGRESS", conclusion: "" }],
  url: "https://github.com/acme/widgets/pull/21",
  baseRefName: "jk",
});
const READY = JSON.stringify({ ...JSON.parse(PR), statusCheckRollup: [] });
const URL21 = "https://github.com/acme/widgets/pull/21";

async function setUp(
  options: {
    stage?: Stage;
    role?: string;
    reply?: string | "none";
    workflow?: boolean;
    leadDecides?: boolean;
  } = {},
) {
  const { stage = "monitor", role = "lead", reply = PR } = options;
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-queue-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage, taskName: "ship it" });
  writeFileSync(
    join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"),
    "- [x] BLOCKING: fixed\n",
  );

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-queue-gh-")));
  if (reply !== "none") writeReplies(bin, reply);
  writeFileSync(
    join(bin, "gh"),
    reply === "none"
      ? `#!/bin/sh\necho 'no pull requests found' >&2\nexit 1\n`
      : `#!/bin/sh\n${answerScript(bin)}`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, Handler[]>();
  const commands = new Map<string, CommandHandler>();
  const tools = new Map<string, Tool>();
  const sent: {
    message: { customType?: string; content?: unknown; display?: boolean };
    options: Record<string, unknown> | undefined;
  }[] = [];
  const events: { channel: string; data: unknown }[] = [];
  const selects: { title: string; answer: (choice: string | undefined) => void }[] = [];
  let name: string | undefined;
  const entries = [
    { type: "custom", customType: "lifecycle-role", data: { kind: "role", role, task: "ship it" } },
  ];
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      on: () => () => {},
      emit: (channel: string, data: unknown) => {
        events.push({ channel, data });
        if (channel === "pi-gui:decision-policy" && options.leadDecides) {
          const answer = {
            values: new Proxy({}, { get: (_t, type) => (type === "merge" ? "lead" : "ask") }),
            workflowThread: false,
          };
          (data as { reply?: (value: Promise<unknown>) => void }).reply?.(Promise.resolve(answer));
        }
      },
    },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    sendMessage: (message: never, opts: never) => {
      sent.push({ message, options: opts });
    },
    appendEntry: () => {},
    registerTool: (tool: { name: string } & Tool) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: (command: string, o: { handler: CommandHandler }) => {
      commands.set(command, o.handler);
    },
    getFlag: (flag: string) =>
      options.workflow && flag === "pi-gui-workflow-lead" ? "wf-1" : undefined,
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = (idle = true) => ({
    cwd: wt,
    hasUI: true,
    isIdle: () => idle,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
    ui: {
      select: (title: string) =>
        new Promise<string | undefined>((resolve) => {
          selects.push({ title, answer: resolve });
        }),
      setStatus: () => {},
    },
  });
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  const fire = async (event: string) => {
    for (const handler of handlers.get(event) ?? []) await handler({}, ctx());
    await tick();
  };
  await fire("session_start");
  return {
    wt,
    sent,
    selects,
    events,
    joins: () => events.filter((e) => e.channel === "pi-gui:merge-queue-join").map((e) => e.data),
    fire,
    tool: async (params: Record<string, unknown>) => {
      const result = await tools
        .get("join_merge_queue")
        ?.execute("c", params, undefined, undefined, ctx());
      return result?.content.map((c) => c.text).join("\n") ?? "";
    },
    runTool: async (name: string, params: Record<string, unknown>) => {
      const result = await tools.get(name)?.execute("c", params, undefined, undefined, ctx());
      return result?.content.map((c) => c.text).join("\n") ?? "";
    },
    command: async (args: string, idle: boolean) => {
      const handler = commands.get("lifecycle-merge-queue-left");
      assert.ok(handler, "the command is registered");
      await handler(args, ctx(idle));
      await tick();
    },
    setReply: (json: string) => writeReplies(bin, json),
    restore: () => {
      process.env.PATH = oldPath;
    },
  };
}

test("the tool joins only a lead at monitor with an open pull request", async () => {
  const ok = await setUp();
  try {
    const reply = await ok.tool({ archive: true });
    assert.match(reply, /PR #21/);
    assert.match(reply, /merge queue/);
    assert.deepEqual(readState(ok.wt)?.mergeApproval, { pr: 21, archive: true });
    assert.deepEqual(ok.joins(), [{ sessionId: "s", pr: 21, url: URL21, base: "jk" }]);
  } finally {
    ok.restore();
  }

  const refused = [{ stage: "review" as const }, { role: "implementer" }, { reply: "none" }];
  for (const options of refused) {
    const t = await setUp(options);
    try {
      const before = readState(t.wt);
      const reply = await t.tool({});
      assert.notEqual(reply, "");
      assert.doesNotMatch(reply, /is in the merge queue/, JSON.stringify(options));
      assert.deepEqual(readState(t.wt), before);
      assert.deepEqual(t.joins(), []);
    } finally {
      t.restore();
    }
  }
});

const LEFT =
  "This pull request left the merge queue before it merged: it was removed, or the queue was off. A Merge option puts it in the queue again.";

test("leaving the queue clears the approval, tells the lead, and the card comes back", async () => {
  const first = await setUp({ reply: READY });
  try {
    await first.fire("agent_settled");
    first.selects[0]?.answer("Merge, keep open");
    await tick();
    assert.deepEqual(readState(first.wt)?.mergeApproval, { pr: 21, archive: false });
    const before = first.sent.length;
    await first.command("removed", false);
    assert.equal(readState(first.wt)?.mergeApproval, undefined);
    assert.equal(first.sent.length, before + 1);
    const left = first.sent[before];
    assert.equal(left?.message.customType, "merge-queue-left");
    assert.equal(left?.message.display, true);
    assert.equal(left?.options?.deliverAs, "steer");
    assert.equal(left?.options?.triggerTurn, true);
    assert.match(String(left?.message.content), /The user removed PR #21 from the merge queue/);
    assert.match(String(left?.message.content), /Do not merge/);
    await first.fire("agent_settled");
    assert.equal(first.selects.length, 2);
    assert.equal(first.selects[1]?.title.split("\n")[0], "PR #21 is ready. Merge it?");
    assert.ok(!first.selects[0]?.title.includes(LEFT));
    assert.ok(first.selects[1]?.title.includes(LEFT), first.selects[1]?.title);
  } finally {
    first.restore();
  }

  const second = await setUp({ reply: READY });
  try {
    await second.fire("agent_settled");
    second.selects[0]?.answer("Merge, keep open");
    await tick();
    const before = second.sent.length;
    await second.command("off The merge queue is off: merge-queue.json is invalid.", true);
    assert.equal(readState(second.wt)?.mergeApproval, undefined);
    assert.equal(second.sent.length, before + 1);
    const left = second.sent[before];
    assert.equal(left?.message.customType, "merge-queue-left");
    assert.equal(left?.message.display, true);
    assert.equal(left?.options?.triggerTurn, true);
    assert.equal(left?.options?.deliverAs, undefined);
    const content = String(left?.message.content);
    assert.match(content, /PR #21/);
    assert.match(content, /Do not merge/);
    assert.match(content, /merge-queue\.json is invalid/);
  } finally {
    second.restore();
  }

  const afterLeave = async (t: Awaited<ReturnType<typeof setUp>>) => {
    const before = { sent: t.sent.length, joins: t.joins().length, events: t.events.length };
    await t.command("removed", true);
    return before;
  };

  const lead = await setUp({ reply: READY, leadDecides: true });
  try {
    await lead.fire("agent_settled");
    assert.equal(lead.joins().length, 1);
    assert.equal(readState(lead.wt)?.mergeApproval?.by, "lead");
    const before = await afterLeave(lead);
    const sentAfterLeave = lead.sent.length;
    await lead.fire("agent_settled");
    const card = lead.selects.at(-1);
    assert.equal(card?.title.split("\n")[0], "PR #21 is ready. Merge it?");
    assert.ok(card?.title.includes(LEFT), card?.title);
    assert.equal(lead.joins().length, before.joins);
    assert.equal(
      lead.sent
        .slice(sentAfterLeave)
        .filter((m) => ["pi-gui.decision", "merge-queued"].includes(String(m.message.customType)))
        .length,
      0,
    );
    lead.selects.at(-1)?.answer("Merge, keep open");
    await tick();
    assert.equal(lead.joins().length, before.joins + 1);
  } finally {
    lead.restore();
  }

  const subtask = await setUp({ reply: READY, workflow: true });
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T09:18:05.123Z") });
  try {
    await subtask.fire("agent_settled");
    subtask.selects[0]?.answer("Merge, keep open");
    await tick();
    assert.equal(subtask.joins().length, 1);
    const before = await afterLeave(subtask);
    assert.equal(readState(subtask.wt)?.mergeApproval, undefined);
    await subtask.fire("agent_settled");
    assert.equal(subtask.selects.length, 2);
    const card = subtask.selects[1];
    assert.equal(card?.title.split("\n")[0], "PR #21 is ready. Merge it?");
    assert.ok(card?.title.includes(LEFT), card?.title);
    assert.equal(subtask.joins().length, before.joins);
    card?.answer("Merge, keep open");
    await tick();
    assert.equal(subtask.joins().length, before.joins + 1);

    const second = await afterLeave(subtask);
    await subtask.fire("agent_settled");
    assert.equal(subtask.selects.length, 3);
    assert.ok(card?.title.includes("Times this task left the queue: 1."), card?.title);
    const third = subtask.selects[2]?.title;
    assert.ok(third?.includes("Times this task left the queue: 2."), third);
    assert.notEqual(third, card?.title);
    assert.equal(subtask.joins().length, second.joins);
  } finally {
    mock.timers.reset();
    subtask.restore();
  }
});

test("a removal from the queue during a stage change keeps the count", async () => {
  const t = await setUp({ reply: READY });
  try {
    writeState(t.wt, {
      stage: "discuss",
      taskName: "ship it",
      mergeLeaves: 1,
      mergeApproval: { pr: 21, archive: false },
    });
    const running = t.runTool("set_stage", { stage: "design", understanding: "Ship it." });
    while (t.selects.length === 0) await tick();
    await t.command("removed", true);
    assert.equal(readState(t.wt)?.mergeLeaves, 2);
    t.selects[0]?.answer("Yes, that's right");
    assert.match(await running, /Stage is now design/);
    assert.equal(readState(t.wt)?.mergeLeaves, 2);
  } finally {
    t.restore();
  }
});
