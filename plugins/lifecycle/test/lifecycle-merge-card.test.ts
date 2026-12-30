import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import type { Stage } from "../src/stages.ts";
import { readState, writeState, type TaskState } from "../src/state.ts";
import { answerScript, writeReplies } from "./support/checks.ts";

const TITLE = "PR #21 is ready. Merge it?";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface SelectCall {
  title: string;
  options: string[];
  signal: AbortSignal | undefined;
  onNote: ((note: string) => void) | undefined;
  /** Like the host: the note reaches `onNote` before `select` returns the choice. */
  answer: (choice: string | undefined, note?: string) => void;
}

interface Sent {
  message: { customType?: string; content?: unknown; display?: boolean };
  options: { triggerTurn?: boolean } | undefined;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

function prJson(isDraft: boolean, checks: unknown[] = [], mergeStateStatus?: string): string {
  return JSON.stringify({
    number: 21,
    url: "https://github.com/acme/widgets/pull/21",
    baseRefName: "jk",
    ...(mergeStateStatus ? { mergeStateStatus } : {}),
    state: "OPEN",
    isDraft,
    mergeable: "MERGEABLE",
    statusCheckRollup: checks,
  });
}

/** A task worktree in `stage`, a fake `gh` first on PATH and the lifecycle extension loaded. */
async function setUp(
  options: {
    stage?: Stage;
    role?: string;
    hasUI?: boolean;
    draft?: boolean;
    state?: Partial<TaskState>;
    flags?: Record<string, unknown>;
    checks?: unknown[];
    reviewLog?: string;
  } = {},
) {
  const { stage = "monitor", role = "lead", hasUI = true, draft = false, state = {} } = options;
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-card-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage, taskName: "ship it", ...state });
  if (options.reviewLog !== undefined)
    writeFileSync(
      join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"),
      options.reviewLog,
    );

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-card-gh-")));
  writeReplies(bin, prJson(draft, options.checks));
  const ghLog = join(bin, "calls.log");
  writeFileSync(join(bin, "gh"), `#!/bin/sh\necho "$1 $2" >> "${ghLog}"\n${answerScript(bin)}`);
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, Handler[]>();
  const selects: SelectCall[] = [];
  const sent: Sent[] = [];
  let name: string | undefined;
  const entries = [
    { type: "custom", customType: "lifecycle-role", data: { kind: "role", role, task: "ship it" } },
  ];
  const bus = new Map<string, ((data: unknown) => void)[]>();
  const events: { channel: string; data: unknown }[] = [];
  const commands = new Map<string, (args: string, ctx: unknown) => Promise<void> | void>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      on: (channel: string, listener: (data: unknown) => void) => {
        bus.set(channel, [...(bus.get(channel) ?? []), listener]);
        return () => {};
      },
      emit: (channel: string, data: unknown) => {
        events.push({ channel, data });
        for (const listener of bus.get(channel) ?? []) listener(data);
      },
    },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    sendMessage: (message: Sent["message"], opts: Sent["options"]) => {
      sent.push({ message, options: opts });
    },
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: (name: string, o: { handler: (args: string, ctx: unknown) => void }) => {
      commands.set(name, o.handler);
    },
    getFlag: (name: string) => options.flags?.[name],
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI,
    sessionManager: { getEntries: () => entries, getSessionId: () => "s" },
    ui: {
      select: (
        title: string,
        opts: string[],
        dialog?: { signal?: AbortSignal; onNote?: (note: string) => void },
      ) =>
        new Promise<string | undefined>((resolve) => {
          selects.push({
            title,
            options: opts,
            signal: dialog?.signal,
            onNote: dialog?.onNote,
            answer: (choice, note) => {
              if (note) dialog?.onNote?.(note);
              resolve(choice);
            },
          });
        }),
      setStatus: () => {},
    },
  };

  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  const fire = async (event: string) => {
    for (const handler of handlers.get(event) ?? []) await handler({}, ctx);
    await tick();
  };
  await fire("session_start");
  const restore = () => {
    process.env.PATH = oldPath;
  };
  const ghCalls = () =>
    existsSync(ghLog) ? readFileSync(ghLog, "utf8").split("\n").filter(Boolean) : [];
  const emit = (channel: string, data: unknown) => fakePi.events.emit(channel, data);
  /** The same task and session opened again: a new extension instance, as after a restart. */
  const reopen = async () => {
    handlers.clear();
    lifecycle(fakePi as never);
    await fire("session_start");
  };
  const setReply = (json: string) => writeReplies(bin, json);
  const sessionName = () => name;
  const joins = () =>
    events.filter((e) => e.channel === "pi-gui:merge-queue-join").map((e) => e.data);
  const runCommand = async (name: string, args: string, idle = true) => {
    const handler = commands.get(name);
    assert.ok(handler, `${name} is registered`);
    await handler(args, { ...ctx, isIdle: () => idle });
    await tick();
  };
  const callTool = async (name: string, params: Record<string, unknown>): Promise<string> => {
    const result = (await tools
      .get(name)
      ?.execute("c", params, new AbortController().signal, undefined, ctx)) as {
      content: { text: string }[];
    };
    return result.content.map((c) => c.text).join("\n");
  };
  const setStage = (params: Record<string, unknown>) => callTool("set_stage", params);
  const message = async (details: unknown, customType = "pi-gui.thread-message") => {
    for (const handler of handlers.get("message_end") ?? []) {
      await handler(
        { message: { role: "custom", customType, content: "x", display: true, details } },
        ctx,
      );
    }
    await tick();
  };
  return {
    message,
    fire,
    callTool,
    setStage,
    selects,
    sent,
    restore,
    ghCalls,
    emit,
    reopen,
    wt,
    setReply,
    sessionName,
    events,
    joins,
    runCommand,
  };
}

test("a ready monitor lead is offered the merge card without waiting for the answer", async () => {
  const t = await setUp();
  try {
    // The fake select never answers; the handler must return anyway.
    await t.fire("agent_settled");
    assert.equal(t.selects.length, 1);
    assert.equal(t.selects[0]?.title.split("\n")[0], TITLE);
    assert.deepEqual(t.selects[0]?.options, ["Merge and archive", "Merge, keep open", "Not yet"]);
    assert.equal(typeof t.selects[0]?.onNote, "function");
    assert.equal(t.sent.length, 0);
  } finally {
    t.restore();
  }
});

test("no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI", async () => {
  const cases = [
    { draft: true },
    { stage: "review" as const },
    { role: "implementer" },
    { hasUI: false },
  ];
  for (const options of cases) {
    const t = await setUp(options);
    try {
      await t.fire("agent_settled");
      assert.equal(t.selects.length, 0, JSON.stringify(options));
    } finally {
      t.restore();
    }
  }
});

const JOIN = {
  sessionId: "s",
  pr: 21,
  url: "https://github.com/acme/widgets/pull/21",
  base: "jk",
};

test("the merge options record the approval, not yet removes it, and a note reaches the lead", async () => {
  const one = await setUp();
  try {
    await one.fire("agent_settled");
    one.selects[0]?.answer("Merge and archive");
    await tick();
    assert.deepEqual(one.joins(), [JOIN]);
    assert.equal(one.sent.length, 1);
    const [first] = one.sent;
    assert.equal(first?.message.customType, "merge-queued");
    assert.equal(first?.message.display, true);
    assert.match(String(first?.message.content), /PR #21/);
    assert.match(String(first?.message.content), /merge queue/);
    assert.ok(!first?.options?.triggerTurn);
    assert.ok(!one.sent.some((m) => m.message.customType === "merge-approved"));
    assert.deepEqual(readState(one.wt)?.mergeApproval, { pr: 21, archive: true });
  } finally {
    one.restore();
  }

  const two = await setUp();
  try {
    await two.fire("agent_settled");
    two.selects[0]?.answer("Merge, keep open", "bump the version");
    await tick();
    assert.deepEqual(two.joins(), [JOIN]);
    assert.equal(two.sent.length, 1);
    assert.equal(two.sent[0]?.message.customType, "merge-queued");
    assert.equal(two.sent[0]?.options?.triggerTurn, true);
    assert.match(String(two.sent[0]?.message.content), /The user added: bump the version$/);
    assert.deepEqual(readState(two.wt)?.mergeApproval, { pr: 21, archive: false });
  } finally {
    two.restore();
  }

  const three = await setUp({ state: { mergeApproval: { pr: 20, archive: false } } });
  try {
    await three.fire("agent_settled");
    assert.equal(three.selects.length, 1);
    three.selects[0]?.answer("Not yet");
    await tick();
    assert.equal(three.sent.length, 0);
    assert.equal(readState(three.wt)?.mergeApproval, undefined);

    await three.fire("agent_settled");
    assert.equal(three.selects.length, 2);
    three.selects[1]?.answer("Not yet", "wait for QA");
    await tick();
    assert.equal(three.sent.length, 1);
    const noted = three.sent[0];
    assert.equal(noted?.message.display, true);
    assert.equal(noted?.options?.triggerTurn, true);
    assert.match(String(noted?.message.content), /Not yet/);
    assert.match(String(noted?.message.content), /wait for QA/);

    await three.fire("agent_settled");
    assert.equal(three.selects.length, 3);
    three.selects[2]?.answer(undefined);
    await tick();
    assert.equal(three.sent.length, 1);
    assert.deepEqual(three.joins(), []);
  } finally {
    three.restore();
  }
});

test("a queued approval shows nothing more, and leaving monitor clears it", async () => {
  const t = await setUp();
  try {
    await t.fire("agent_settled");
    t.selects[0]?.answer("Merge and archive");
    await tick();
    await t.fire("agent_settled");
    await t.fire("agent_settled");
    await t.reopen();
    await t.fire("agent_start");
    await t.fire("agent_settled");
    assert.equal(t.selects.length, 1);
    assert.equal(t.sent.filter((m) => m.message.customType === "merge-queued").length, 1);
    assert.equal(t.joins().length, 1);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: true });

    const result = await t.setStage({ stage: "review" });
    assert.match(result, /Stage is now review/);
    assert.equal(readState(t.wt)?.stage, "review");
    assert.equal(readState(t.wt)?.mergeApproval, undefined);
  } finally {
    t.restore();
  }
});

test("one merge card at a time, and a new run closes it", async () => {
  const t = await setUp();
  try {
    await t.fire("agent_settled");
    assert.equal(t.selects.length, 1);
    const first = t.selects[0];
    assert.equal(first?.signal?.aborted, false);

    await t.fire("agent_settled");
    assert.equal(t.selects.length, 1);

    await t.fire("agent_start");
    assert.equal(first?.signal?.aborted, true);

    await t.fire("agent_settled");
    assert.equal(t.selects.length, 2);
    assert.equal(t.selects[1]?.signal?.aborted, false);
  } finally {
    t.restore();
  }
});

test("the merge card shows the pull request link and the summary", async () => {
  const pullRequests = [
    { number: 9, url: "https://github.com/o/r/pull/9" },
    { number: 21, url: "https://github.com/o/r/pull/21" },
  ];
  const rest = (title: string) => title.split("\n").slice(1).join("\n").trim();

  const pushed = await setUp({ state: { summary: "Ships it." } });
  try {
    pushed.emit("pi-gui:pull-requests", { sessionId: "s", pullRequests });
    await pushed.fire("agent_settled");
    assert.equal(pushed.selects.length, 1);
    const title = pushed.selects[0]?.title ?? "";
    assert.equal(title.split("\n")[0], TITLE);
    assert.equal(rest(title), "[#21](https://github.com/o/r/pull/21)\n\nShips it.");
    assert.deepEqual(pushed.ghCalls(), ["pr view", "api graphql"]);
  } finally {
    pushed.restore();
  }

  const bare = await setUp();
  try {
    await bare.fire("agent_settled");
    assert.equal(bare.selects[0]?.title, TITLE);
  } finally {
    bare.restore();
  }

  const other = await setUp({ state: { summary: "Ships it." } });
  try {
    other.emit("pi-gui:pull-requests", { sessionId: "other", pullRequests });
    await other.fire("agent_settled");
    assert.equal(rest(other.selects[0]?.title ?? ""), "Ships it.");
  } finally {
    other.restore();
  }
});

test("a workflow lead's open pull request joins the merge queue with no card, and one with an open blocking finding does not", async () => {
  const flags = { "pi-gui-workflow-lead": "wf-1" };
  const passed = { status: "COMPLETED", conclusion: "SUCCESS" };
  const closed = "- [x] BLOCKING: fixed\n";

  const ready = await setUp({ flags, checks: [passed], reviewLog: closed });
  try {
    await ready.fire("agent_settled");
    await ready.fire("agent_settled");
    assert.equal(ready.sent.length, 1);
    await ready.reopen();
    await ready.fire("agent_start");
    await ready.fire("agent_settled");
    assert.equal(ready.sent.length, 1, "no second message after the session is reopened");
    const [only] = ready.sent;
    assert.equal(only?.message.customType, "merge-queued");
    assert.equal(only?.message.display, true);
    assert.match(String(only?.message.content), /PR #21/);
    assert.ok(!only?.options?.triggerTurn);
    assert.equal(ready.selects.length, 0);
    assert.equal(ready.joins().length, 1);
    assert.equal((ready.joins()[0] as { pr: number }).pr, 21);
    assert.deepEqual(readState(ready.wt)?.mergeApproval, { pr: 21, archive: false });
    assert.ok(!ready.sent.some((m) => m.message.customType === "merge-approved"));
  } finally {
    ready.restore();
  }

  // The standing approval waits in the queue for the checks; the queue merges nothing before they pass.
  const waiting = [
    { checks: [{ status: "COMPLETED", conclusion: "FAILURE" }], reviewLog: closed },
    { checks: [{ status: "IN_PROGRESS", conclusion: "" }], reviewLog: closed },
  ];
  for (const options of waiting) {
    const t = await setUp({ flags, ...options });
    try {
      await t.fire("agent_settled");
      assert.equal(t.selects.length, 0, JSON.stringify(options));
      assert.equal(t.joins().length, 1, JSON.stringify(options));
      assert.deepEqual(
        t.sent.map((m) => m.message.customType),
        ["merge-queued"],
        JSON.stringify(options),
      );
    } finally {
      t.restore();
    }
  }

  const blocked = await setUp({ flags, checks: [passed], reviewLog: "- [ ] BLOCKING: broken\n" });
  try {
    await blocked.fire("agent_settled");
    assert.equal(blocked.sent.length, 0);
    assert.equal(blocked.selects.length, 0);
    assert.equal(blocked.joins().length, 0);
  } finally {
    blocked.restore();
  }

  const plain = await setUp({ checks: [passed], reviewLog: closed });
  try {
    await plain.fire("agent_settled");
    assert.equal(plain.selects.length, 1);
    assert.equal(plain.selects[0]?.title, TITLE);
    assert.equal(plain.sent.length, 0);
    assert.equal(plain.joins().length, 0);
  } finally {
    plain.restore();
  }
});

test("a merge answer on a merge card shown again joins the merge queue", async () => {
  const restored = (title: string, option: string) => ({
    id: "m1",
    kind: "message",
    appSender: { kind: "pi-gui" },
    restoredAnswer: { title, option },
  });
  const t = await setUp();
  try {
    await t.message(restored(`${TITLE}\n\nPR body`, "Merge and archive"));
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: true });
    assert.equal(t.joins().length, 1);
    assert.equal((t.joins()[0] as { pr: number }).pr, 21);

    await t.message(restored(TITLE, "Not yet"));
    assert.equal(readState(t.wt)?.mergeApproval, undefined);

    await t.message(restored("Which database?", "Merge, keep open"));
    await t.message({ id: "m2", kind: "message", appSender: { kind: "pi-gui" } });
    assert.equal(readState(t.wt)?.mergeApproval, undefined);
    assert.equal(t.joins().length, 1);
  } finally {
    t.restore();
  }

  const worker = await setUp({ role: "implementer" });
  try {
    await worker.message(restored(TITLE, "Merge, keep open"));
    assert.equal(readState(worker.wt)?.mergeApproval, undefined);
    assert.equal(worker.joins().length, 0);
  } finally {
    worker.restore();
  }
});

test("screenshots in the summary do not count toward its limit and reach the merge card unchanged", async () => {
  const images =
    "\n\n![Before the change, abc1234, 10:00](</tmp/scratch folder/before.png>)\n\n" +
    "![After the change, abc1234, 10:01](/tmp/scratch/after.png)\n\n";
  const link = "[Live preview](http://localhost:5173/)";
  // Without the images and the white space after each, `head` and `link` remain.
  const summary = (length: number) => {
    const head = "x".repeat(length - link.length - 2);
    return `${head}${images}${link}`;
  };
  const t = await setUp({ state: { summary: "old" } });
  try {
    const long = await t.setStage({ stage: "monitor", summary: summary(801) });
    assert.match(long, /801/);
    assert.match(long, /800/);
    assert.equal(readState(t.wt)?.summary, "old");

    const ok = await t.setStage({ stage: "monitor", summary: summary(800) });
    assert.match(ok, /Stage is now monitor/);
    await t.fire("agent_settled");
    assert.equal(t.selects[0]?.title, `${TITLE}\n\n${summary(800)}`);
  } finally {
    t.restore();
  }
});

test("image markup in code or after a backslash counts toward the summary limit", async () => {
  const image = "![Board](</tmp/scratch folder/board.png>)";
  const t = await setUp({ state: { summary: "old" } });
  try {
    for (const literal of [`\`${image}\``, `\`\`\`\n${image}\n\`\`\``, `\\${image}`]) {
      const summary = `${"x".repeat(799 - literal.length)}\n\n${literal}\n\n${image}`;
      const reply = await t.setStage({ stage: "monitor", summary });
      assert.match(reply, /801/, literal);
      assert.equal(readState(t.wt)?.summary, "old", literal);
    }
  } finally {
    t.restore();
  }
});
