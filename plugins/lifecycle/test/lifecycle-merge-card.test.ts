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

function prJson(isDraft: boolean, checks: unknown[] = []): string {
  return JSON.stringify({
    number: 21,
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
  writeFileSync(join(bin, "reply.json"), prJson(draft, options.checks));
  const ghLog = join(bin, "calls.log");
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho "$@" >> "${ghLog}"\ncat "${join(bin, "reply.json")}"\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, Handler[]>();
  const selects: SelectCall[] = [];
  const sent: Sent[] = [];
  let name: string | undefined;
  const entries = [
    { type: "custom", customType: "lifecycle-role", data: { kind: "role", role, task: "ship it" } },
  ];
  const bus = new Map<string, ((data: unknown) => void)[]>();
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      on: (channel: string, listener: (data: unknown) => void) => {
        bus.set(channel, [...(bus.get(channel) ?? []), listener]);
        return () => {};
      },
      emit: (channel: string, data: unknown) => {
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
    registerTool: () => {},
    registerFlag: () => {},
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
  const message = async (details: unknown, customType = "pi-gui.thread-message") => {
    for (const handler of handlers.get("message_end") ?? []) {
      await handler(
        { message: { role: "custom", customType, content: "x", display: true, details } },
        ctx,
      );
    }
    await tick();
  };
  return { fire, selects, sent, restore, ghCalls, emit, reopen, message, wt };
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

test("the merge options record the approval, not yet removes it, and a note reaches the lead", async () => {
  const t = await setUp();
  try {
    await t.fire("agent_settled");
    t.selects[0]?.answer("Merge and archive");
    await tick();
    assert.equal(t.sent.length, 1);
    const [first] = t.sent;
    assert.equal(first?.message.customType, "merge-approved");
    assert.equal(first?.message.display, true);
    assert.match(String(first?.message.content), /PR #21/);
    assert.equal(first?.options?.triggerTurn, true);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: true });

    await t.fire("agent_settled");
    assert.equal(t.selects.length, 2);
    t.selects[1]?.answer("Merge, keep open", "bump the version");
    await tick();
    assert.equal(t.sent.length, 2);
    assert.equal(t.sent[1]?.message.customType, "merge-approved");
    assert.match(String(t.sent[1]?.message.content), /The user added: bump the version$/);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: false });

    await t.fire("agent_settled");
    assert.equal(t.selects.length, 3);
    t.selects[2]?.answer("Not yet");
    await tick();
    assert.equal(t.sent.length, 2);
    assert.equal(readState(t.wt)?.mergeApproval, undefined);

    await t.fire("agent_settled");
    assert.equal(t.selects.length, 4);
    t.selects[3]?.answer("Not yet", "wait for QA");
    await tick();
    assert.equal(t.sent.length, 3);
    const noted = t.sent[2];
    assert.equal(noted?.message.display, true);
    assert.equal(noted?.options?.triggerTurn, true);
    assert.match(String(noted?.message.content), /Not yet/);
    assert.match(String(noted?.message.content), /wait for QA/);

    await t.fire("agent_settled");
    assert.equal(t.selects.length, 5);
    t.selects[4]?.answer(undefined);
    await tick();
    assert.equal(t.sent.length, 3);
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
    assert.equal(pushed.ghCalls().length, 1);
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

test("a workflow lead's ready, green pull request is merged with no card, and a blocked one is not", async () => {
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
    assert.equal(only?.message.customType, "merge-approved");
    assert.equal(only?.message.display, true);
    assert.match(String(only?.message.content), /PR #21/);
    assert.equal(only?.options?.triggerTurn, true);
    assert.equal(ready.selects.length, 0);
  } finally {
    ready.restore();
  }

  const blocked = [
    { checks: [{ status: "COMPLETED", conclusion: "FAILURE" }], reviewLog: closed },
    { checks: [{ status: "IN_PROGRESS", conclusion: "" }], reviewLog: closed },
    { checks: [passed], reviewLog: "- [ ] BLOCKING: broken\n" },
  ];
  for (const options of blocked) {
    const t = await setUp({ flags, ...options });
    try {
      await t.fire("agent_settled");
      assert.equal(t.sent.length, 0, JSON.stringify(options));
      assert.equal(t.selects.length, 0, JSON.stringify(options));
    } finally {
      t.restore();
    }
  }

  const plain = await setUp({ checks: [passed], reviewLog: closed });
  try {
    await plain.fire("agent_settled");
    assert.equal(plain.selects.length, 1);
    assert.equal(plain.selects[0]?.title, TITLE);
    assert.equal(plain.sent.length, 0);
  } finally {
    plain.restore();
  }
});

test("a merge answer on a merge card shown again records the approval", async () => {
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
    assert.equal(t.sent.length, 0);

    await t.message(restored(TITLE, "Not yet"));
    assert.equal(readState(t.wt)?.mergeApproval, undefined);

    await t.message(restored("Which database?", "Merge, keep open"));
    await t.message({ id: "m2", kind: "message", appSender: { kind: "pi-gui" } });
    await t.message({
      id: "m3",
      kind: "message",
      senderWorkspaceId: "w",
      senderSessionId: "s",
      project: "p",
      restoredAnswer: { title: TITLE, option: "Merge, keep open" },
    });
    await t.message(restored(TITLE, "Merge, keep open"), "something-else");
    assert.equal(readState(t.wt)?.mergeApproval, undefined);
    assert.equal(t.sent.length, 0);
  } finally {
    t.restore();
  }

  const worker = await setUp({ role: "implementer" });
  try {
    await worker.message(restored(TITLE, "Merge, keep open"));
    assert.equal(readState(worker.wt)?.mergeApproval, undefined);
  } finally {
    worker.restore();
  }
});
