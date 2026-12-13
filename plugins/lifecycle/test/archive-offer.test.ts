import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { ARCHIVE_OPTION, ARCHIVE_QUESTION, KEEP_OPTION } from "../src/archive-offer.ts";
import { STAGES, type Stage } from "../src/stages.ts";
import { readState } from "../src/state.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;
type Answer = string | undefined;

interface Thread {
  /** The thread's role, as saved in its session: a lead is the thread nobody briefed. */
  role: "lead" | "worker" | "blocked" | "none";
  /** Where the thread runs: a task worktree of an OpenSpec repository, or the primary checkout. */
  place?: "task-worktree" | "primary";
  stage?: Stage;
  outcome?: "closed" | "completed";
  hasUI?: boolean;
  summary?: string;
  /** The lead runs a subtask of an epic workflow. */
  workflowLead?: boolean;
}

function repo(): { primary: string; worktree: string } {
  const primary = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-offer-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(primary, "init", "-q", "-b", "main");
  mkdirSync(join(primary, "openspec"));
  writeFileSync(join(primary, "openspec", "config.yaml"), "schema: spec-driven\n");
  git(primary, "add", ".");
  git(
    primary,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.invalid",
    "commit",
    "-q",
    "-m",
    "x",
  );
  const worktree = `${primary}-task`;
  git(primary, "worktree", "add", "-q", worktree, "-b", "task");
  return { primary, worktree };
}

/** Runs the real lifecycle extension in a thread with a fake pi, and settles runs on demand. */
async function startThread(thread: Thread) {
  const { primary, worktree } = repo();
  const cwd = thread.place === "primary" ? primary : worktree;
  mkdirSync(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  writeFileSync(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({
      stage: thread.stage ?? "done",
      taskName: "Task",
      ...(thread.outcome ? { outcome: thread.outcome } : {}),
      ...(thread.summary ? { summary: thread.summary } : {}),
    }),
  );
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-offer-gh-")));
  const ghLog = join(bin, "calls.log");
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho "$@" >> "${ghLog}"\necho '{"number":99,"title":"From gh","url":"https://github.com/o/r/pull/99"}'\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  const handlers = new Map<string, Handler[]>();
  const emit = async (event: string, payload: unknown, ctx: unknown) => {
    for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
  };
  const emitted: { channel: string; data: unknown }[] = [];
  const bus = new Map<string, ((data: unknown) => void)[]>();
  const pi = {
    on: (name: string, handler: Handler) =>
      handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    registerTool: () => undefined,
    registerFlag: () => {},
    getFlag: (name: string) =>
      thread.workflowLead && name === "pi-gui-workflow-lead" ? "wf-1" : undefined,
    registerMcpServer: () => undefined,
    unregisterMcpServer: () => undefined,
    appendEntry: () => undefined,
    getSessionName: () => undefined,
    setSessionName: () => undefined,
    events: {
      on: (channel: string, listener: (data: unknown) => void) => {
        bus.set(channel, [...(bus.get(channel) ?? []), listener]);
        return () => {};
      },
      emit: (channel: string, data: unknown) => {
        emitted.push({ channel, data });
        for (const listener of bus.get(channel) ?? []) listener(data);
      },
    },
  };
  const cards: { question: string; options: string[]; answer: (value: Answer) => void }[] = [];
  const saved =
    thread.role === "worker"
      ? { role: "implementer", task: "x" }
      : thread.role === "blocked"
        ? { kind: "blocked", error: "bad brief" }
        : undefined;
  const ctx = {
    cwd,
    hasUI: thread.hasUI ?? true,
    sessionManager: {
      getSessionId: () => "lead-session",
      getEntries: () =>
        saved ? [{ type: "custom", customType: "lifecycle-role", data: saved }] : [],
    },
    ui: {
      setStatus: () => undefined,
      select: (question: string, options: string[]) =>
        new Promise<Answer>((resolve) => cards.push({ question, options, answer: resolve })),
    },
  };
  lifecycle(pi as never);
  await emit("session_start", {}, ctx);
  // A thread nobody briefed leads the task, as soon as the user's first message arrives.
  if (thread.role === "lead") await emit("input", { text: "The PR is merged." }, ctx);
  return {
    worktree,
    cards,
    emitted,
    push: (data: unknown) => pi.events.emit("pi-gui:pull-requests", data),
    ghCalls: () => (existsSync(ghLog) ? readFileSync(ghLog, "utf8").trim() : ""),
    settle: async (aborted = false) => {
      const oldPath = process.env.PATH;
      process.env.PATH = `${bin}${delimiter}${oldPath}`;
      try {
        await emit("agent_settled", { aborted }, ctx);
        await new Promise((resolve) => setImmediate(resolve));
      } finally {
        process.env.PATH = oldPath;
      }
    },
  };
}

async function offersAfterSettling(thread: Thread, aborted = false): Promise<boolean> {
  const started = await startThread(thread);
  await started.settle(aborted);
  return started.cards.length > 0;
}

test("only a lead whose task is at Done is offered the archive", async () => {
  for (const stage of STAGES) {
    assert.equal(
      await offersAfterSettling({ role: "lead", stage }),
      stage === "done",
      `lead at ${stage}`,
    );
  }
  assert.equal(await offersAfterSettling({ role: "worker" }), false, "a worker at Done");
  assert.equal(
    await offersAfterSettling({ role: "blocked" }),
    false,
    "a thread whose brief could not be read",
  );
  assert.equal(
    await offersAfterSettling({ role: "lead", place: "primary" }),
    false,
    "outside a task worktree",
  );
  assert.equal(
    await offersAfterSettling({ role: "lead", workflowLead: true }),
    false,
    "a workflow lead at Done",
  );
  const lead = await startThread({ role: "lead" });
  await lead.settle();
  assert.equal(lead.cards.length, 1);
  assert.equal(lead.cards[0].question.split("\n")[0], ARCHIVE_QUESTION);
  assert.deepEqual(lead.cards[0].options, [ARCHIVE_OPTION, KEEP_OPTION]);
});

test("a stopped run or a thread without cards gets no archive offer", async () => {
  assert.equal(await offersAfterSettling({ role: "lead" }, true), false, "stopped run");
  assert.equal(await offersAfterSettling({ role: "lead", hasUI: false }), false, "no cards");
  assert.equal(await offersAfterSettling({ role: "lead" }), true, "control");
});

test("no second archive offer while one is open", async () => {
  const lead = await startThread({ role: "lead" });
  await lead.settle();
  assert.equal(lead.cards.length, 1);
  // Another run settles with the card still open: a worker's report or a scheduled wake-up.
  await lead.settle();
  await lead.settle();
  assert.equal(lead.cards.length, 1);
  // Once the card is closed without an answer, the next settled run offers it again.
  lead.cards[0].answer(undefined);
  await new Promise((resolve) => setImmediate(resolve));
  await lead.settle();
  assert.equal(lead.cards.length, 2);
});

test("a task kept open is not offered the archive again", async () => {
  const lead = await startThread({ role: "lead" });
  await lead.settle();
  lead.cards[0].answer(KEEP_OPTION);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(readState(lead.worktree)?.archiveOffer, "kept");
  await lead.settle();
  assert.equal(lead.cards.length, 1);
  assert.deepEqual(lead.emitted, []);
});

test("archiving sends the thread's own session id", async () => {
  const lead = await startThread({ role: "lead" });
  await lead.settle();
  lead.cards[0].answer(ARCHIVE_OPTION);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(lead.emitted, [
    { channel: "pi-gui:archive-task", data: { sessionId: "lead-session" } },
  ]);
});

test("a lead whose task was completed without merging is offered the archive", async () => {
  assert.equal(
    await offersAfterSettling({ role: "lead", stage: "done", outcome: "completed" }),
    true,
  );
  const lead = await startThread({ role: "lead", stage: "done", outcome: "completed" });
  await lead.settle();
  lead.cards[0].answer(KEEP_OPTION);
  await new Promise((resolve) => setImmediate(resolve));
  await lead.settle();
  assert.equal(lead.cards.length, 1);
});

test("a lead whose task was closed without merging is offered the archive", async () => {
  assert.equal(await offersAfterSettling({ role: "lead", stage: "done", outcome: "closed" }), true);
  const lead = await startThread({ role: "lead", stage: "done", outcome: "closed" });
  await lead.settle();
  lead.cards[0].answer(KEEP_OPTION);
  await new Promise((resolve) => setImmediate(resolve));
  await lead.settle();
  assert.equal(lead.cards.length, 1);
});

test("the archive card shows the pull request link and the summary", async () => {
  const rest = (title: string) => title.split("\n").slice(1).join("\n").trim();
  const merged = await startThread({ role: "lead", summary: "Merged it." });
  merged.push({
    sessionId: "lead-session",
    pullRequests: [
      { number: 9, url: "https://github.com/o/r/pull/9" },
      { number: 21, url: "https://github.com/o/r/pull/21" },
    ],
  });
  const closed = await startThread({ role: "lead", outcome: "closed", summary: "Dropped." });
  closed.push({
    sessionId: "lead-session",
    pullRequests: [{ number: 21, url: "javascript:alert(1)" }],
  });
  const bare = await startThread({ role: "lead" });
  for (const t of [merged, closed, bare]) await t.settle();

  for (const t of [merged, closed, bare]) {
    assert.equal(t.cards.length, 1);
    assert.deepEqual(t.cards[0].options, ["Archive task", "Keep open"]);
    assert.equal(t.ghCalls(), "");
  }
  const first = merged.cards[0].question;
  assert.equal(first.split("\n")[0], "Task done. Archive this thread?");
  assert.equal(rest(first), "[#21](https://github.com/o/r/pull/21)\n\nMerged it.");
  assert.equal(rest(closed.cards[0].question), "Dropped.");
  assert.equal(bare.cards[0].question, "Task done. Archive this thread?");
});
