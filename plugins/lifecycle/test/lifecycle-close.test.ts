import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import lifecycle from "../extensions/lifecycle.ts";
import { readState as readFullState, writeState, type TaskState } from "../src/state.ts";
import { withoutTimes } from "./support/harness.ts";

const readState = (root: string) => withoutTimes(readFullState(root));

type GhReply = { state: "OPEN" | "MERGED" | "CLOSED" } | "none" | "auth";

function ghScript(gh: GhReply, log: string, delay = false): string {
  return (
    `echo "$@" >> "${log}"\n` +
    (delay ? "sleep 1\n" : "") +
    (gh === "none"
      ? `echo 'no pull requests found for branch "pi/drop"' >&2\nexit 1`
      : gh === "auth"
        ? `echo 'gh: To get started with GitHub CLI, please run: gh auth login' >&2\nexit 1`
        : `echo '${JSON.stringify(gh)}'`)
  );
}

async function setup(
  gh: GhReply,
  taskName = "drop it",
  /** The thread runs an epic workflow and never left discuss. */
  epic = false,
) {
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-close-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/drop");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  writeState(wt, { stage: epic ? "discuss" : "build", taskName });

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  const ghLog = join(bin, "calls.log");
  writeFileSync(join(bin, "gh"), `#!/bin/sh\n${ghScript(gh, ghLog)}\n`);
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, ((event: unknown, ctx: unknown) => unknown)[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  let name: string | undefined;
  const emitted: { channel: string; data: unknown }[] = [];
  const asked: { title: string; options: string[] }[] = [];
  const fakePi = {
    on: (event: string, handler: (event: unknown, ctx: unknown) => unknown) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    appendEntry: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: () => undefined,
    events: {
      on: () => () => {},
      emit: (channel: string, data: unknown) => {
        if (channel === "pi-gui:reply-owed") return;
        if (channel !== "pi-gui:decision-policy") emitted.push({ channel, data });
        else if (epic)
          (data as { reply: (answer: Promise<unknown>) => void }).reply(
            Promise.resolve({ values: {}, workflowThread: true, queued: false }),
          );
      },
    },
  };
  const ctx = {
    cwd: wt,
    hasUI: false,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
      ],
      getSessionId: () => "lead-1",
    },
    ui: {
      // The user approves every Done card; a switch of ending is answered "Change ending".
      select: async (title: string, options: string[]) => {
        asked.push({ title, options });
        return options.includes("Change ending") ? "Change ending" : "Done, keep open";
      },
    },
  };
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
  const call = async (
    params: Record<string, unknown>,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<string> => {
    const result = (await tools.get("set_stage")?.execute("c", params, signal, undefined, ctx)) as {
      content: { text: string }[];
    };
    return result.content.map((c) => c.text).join("\n");
  };
  return {
    wt,
    asked,
    emitted,
    call,
    name: () => name,
    setGh: (reply: GhReply, delay = false) => {
      writeFileSync(join(bin, "gh"), `#!/bin/sh\n${ghScript(reply, ghLog, delay)}\n`);
    },
    ghCalls: (): string[] =>
      existsSync(ghLog) ? readFileSync(ghLog, "utf8").split("\n").filter(Boolean) : [],
    clearGhCalls: () => rmSync(ghLog, { force: true }),
    done: () => {
      process.env.PATH = oldPath;
    },
  };
}

const complete = {
  stage: "done",
  outcome: "completed",
  reason: "root cause found",
  summary: "Found the cause.",
};
const close = {
  stage: "done",
  outcome: "closed",
  reason: "fixed elsewhere",
  summary: "Dropped.",
};

test("completing a task moves it to done after the user approves the card", async () => {
  const t = await setup("none", "look into it");
  try {
    const reply = await t.call({ ...complete, summary: "Found it." });
    assert.equal(t.asked.length, 1);
    const [card] = t.asked;
    assert.equal(card?.title.split("\n")[0], "End look into it as completed?");
    assert.equal(
      (card?.title ?? "").split("\n").slice(1).join("\n").trim(),
      "root cause found\n\nFound it.",
    );
    assert.deepEqual(card?.options, ["Done and archive", "Done, keep open"]);
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "look into it",
      outcome: "completed",
      summary: "Found it.",
      reason: "root cause found",
    });
    assert.equal(t.name(), "[Done] look into it");
    assert.match(reply, /root cause found/);
    assert.deepEqual(t.emitted, [{ channel: "pi-gui:task-done", data: { sessionId: "lead-1" } }]);
  } finally {
    t.done();
  }
});

test("a thread that runs an epic workflow ends from discuss on the Done card", async () => {
  const t = await setup("none", "Faster app", true);
  try {
    const reply = await t.call({
      stage: "done",
      outcome: "completed",
      reason: "Every subtask is merged and the goal is met.",
      summary: "The epic is finished.",
    });
    assert.equal(t.asked.length, 1);
    assert.equal(t.asked[0]?.title.split("\n")[0], "End Faster app as completed?");
    assert.deepEqual(t.asked[0]?.options, ["Done and archive", "Done, keep open"]);
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "Faster app",
      outcome: "completed",
      summary: "The epic is finished.",
      reason: "Every subtask is merged and the goal is met.",
    });
    assert.equal(t.name(), "[Done] Faster app");
    assert.match(reply, /Every subtask is merged/);
    assert.deepEqual(t.emitted, [{ channel: "pi-gui:task-done", data: { sessionId: "lead-1" } }]);
  } finally {
    t.done();
  }
});

test("two ending calls in one batch stand the task down once", async () => {
  const t = await setup("none");
  try {
    await Promise.all([t.call(complete), t.call(close)]);
    assert.equal(t.emitted.length, 1);
    assert.equal(readState(t.wt)?.stage, "done");
  } finally {
    t.done();
  }
});

test("stopping the run while the pull request is checked leaves the task unchanged", async () => {
  const t = await setup("none");
  try {
    t.setGh("none", true);
    const controller = new AbortController();
    const pending = t.call(close, controller.signal);
    setTimeout(() => controller.abort(), 200);
    await pending;
    assert.deepEqual(readState(t.wt), { stage: "build", taskName: "drop it" });
    assert.equal(t.emitted.length, 0);
  } finally {
    t.done();
  }
});

test("closing a task moves it to done after the user approves the card", async () => {
  const t = await setup("none");
  try {
    const reply = await t.call(close);
    assert.equal(t.asked.length, 1);
    assert.equal(t.asked[0]?.title.split("\n")[0], "Close drop it?");
    assert.match(t.asked[0]?.title ?? "", /fixed elsewhere/);
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "drop it",
      outcome: "closed",
      summary: "Dropped.",
      reason: "fixed elsewhere",
    });
    assert.equal(t.name(), "[Closed] drop it");
    assert.match(reply, /fixed elsewhere/);
    assert.deepEqual(t.emitted, [{ channel: "pi-gui:task-done", data: { sessionId: "lead-1" } }]);
  } finally {
    t.done();
  }
});

test("a task whose pull request is closed can be completed or closed", async () => {
  for (const [params, outcome] of [
    [complete, "completed"],
    [close, "closed"],
  ] as const) {
    const t = await setup({ state: "CLOSED" });
    try {
      await t.call(params);
      assert.equal(readState(t.wt)?.stage, "done");
      assert.equal(readState(t.wt)?.outcome, outcome);
    } finally {
      t.done();
    }
  }
});

test("ending without merging is refused when it does not apply", async () => {
  for (const outcome of ["completed", "closed"]) {
    const params = { stage: "done", outcome, reason: "why", summary: "s" };
    const cases: { label: string; gh: GhReply; params: Record<string, unknown>; reply?: RegExp }[] =
      [
        { label: "open", gh: { state: "OPEN" }, params, reply: /must be closed first/ },
        { label: "merged", gh: { state: "MERGED" }, params, reply: /done without an outcome/ },
        { label: "auth", gh: "auth", params },
        { label: "no reason", gh: "none", params: { stage: "done", outcome, summary: "s" } },
        { label: "blank reason", gh: "none", params: { ...params, reason: "   " } },
        { label: "wrong stage", gh: "none", params: { stage: "review", outcome, reason: "why" } },
      ];
    if (outcome === "closed")
      cases.push({
        label: "unknown",
        gh: "none",
        params: { ...params, outcome: "abandoned" },
        reply: /completed[\s\S]*closed/,
      });
    for (const c of cases) {
      const t = await setup(c.gh);
      try {
        const reply = await t.call(c.params);
        assert.equal(t.asked.length, 0, c.label);
        assert.equal(t.emitted.length, 0, c.label);
        assert.deepEqual(readState(t.wt), { stage: "build", taskName: "drop it" }, c.label);
        if (c.reply) assert.match(reply, c.reply, c.label);
      } finally {
        t.done();
      }
    }
  }
});

test("moving a finished task back clears the outcome", async () => {
  for (const params of [complete, close]) {
    const t = await setup("none");
    try {
      await t.call(params);
      await t.call({ stage: "design" });
      assert.deepEqual(readState(t.wt), {
        stage: "design",
        taskName: "drop it",
        summary: params.summary,
      });
      assert.equal(t.name(), "[Design] drop it");
    } finally {
      t.done();
    }
  }
});

test("the lead can switch a finished task between endings", async () => {
  const t = await setup("none");
  try {
    const signalled = [{ channel: "pi-gui:task-done", data: { sessionId: "lead-1" } }];
    await t.call(close);
    assert.equal(t.name(), "[Closed] drop it");
    assert.deepEqual(t.emitted, signalled);

    await t.call(complete);
    assert.deepEqual(t.emitted, signalled);
    assert.equal(readState(t.wt)?.outcome, "completed");
    assert.equal(t.name(), "[Done] drop it");

    const refused = await t.call({ stage: "done", summary: "Merged." });
    assert.match(refused, /not merged/);
    assert.deepEqual(t.emitted, signalled);
    assert.equal(readState(t.wt)?.outcome, "completed");
    assert.equal(t.name(), "[Done] drop it");

    t.setGh({ state: "MERGED" });
    await t.call({ stage: "done", summary: "Merged." });
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "drop it",
      summary: "Merged.",
    });
    assert.equal(t.name(), "[Merged] drop it");
    assert.deepEqual(t.emitted, signalled);

    const blocked = await t.call(close);
    assert.match(blocked, /done without an outcome/);
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "drop it",
      summary: "Merged.",
    });
    assert.equal(t.name(), "[Merged] drop it");

    await t.call({ stage: "done", summary: "New recap." });
    assert.equal(readState(t.wt)?.summary, "New recap.");

    assert.equal(t.asked.length, 3);
    assert.deepEqual(t.asked[0]?.options, ["Done and archive", "Done, keep open"]);
    for (const index of [1, 2]) {
      assert.equal(t.asked[index]?.title.split("\n")[0], "Change how drop it ended?");
      assert.deepEqual(t.asked[index]?.options, ["Change ending"]);
    }
    assert.deepEqual(t.emitted, signalled);
  } finally {
    t.done();
  }
});

test("a summary is stored when entering done and replaced by a later call", async () => {
  const t = await setup("none");
  try {
    await t.call({ ...complete, summary: "  Found the cause.  " });
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "drop it",
      outcome: "completed",
      reason: "root cause found",
      summary: "Found the cause.",
    });

    writeState(t.wt, { stage: "monitor", taskName: "drop it", summary: "old" });
    assert.match(await t.call({ stage: "monitor", summary: "new" }), /Stage is now monitor/);
    assert.deepEqual(readState(t.wt), { stage: "monitor", taskName: "drop it", summary: "new" });

    assert.match(
      await t.call({ stage: "monitor", backlog_task: "TASK-7" }),
      /Stage is now monitor/,
    );
    assert.deepEqual(readState(t.wt), {
      stage: "monitor",
      taskName: "drop it",
      backlogTask: "TASK-7",
      summary: "new",
    });
  } finally {
    t.done();
  }
});

test("a missing, blank or too long summary is refused when entering monitor or done", async () => {
  const base = { stage: "done", outcome: "completed", reason: "why" };
  const build: TaskState = { stage: "build", taskName: "drop it" };
  const review: TaskState = { stage: "review", taskName: "drop it" };
  const cases: { state: TaskState; params: Record<string, unknown>; reply: RegExp[] }[] = [
    { state: build, params: base, reply: [/needs a "summary"/] },
    { state: build, params: { ...base, summary: "   " }, reply: [/needs a "summary"/] },
    { state: build, params: { ...base, summary: "x".repeat(801) }, reply: [/801/, /800/] },
    { state: review, params: { stage: "monitor" }, reply: [/needs a "summary"/] },
  ];
  const t = await setup("none");
  try {
    for (const c of cases) {
      writeState(t.wt, c.state);
      const reply = await t.call(c.params);
      for (const re of c.reply) assert.match(reply, re);
      assert.equal(t.emitted.length, 0);
      assert.deepEqual(readState(t.wt), c.state);
    }
    writeState(t.wt, build);
    await t.call({ ...base, summary: "x".repeat(800) });
    assert.deepEqual(readState(t.wt), {
      stage: "done",
      taskName: "drop it",
      outcome: "completed",
      reason: "why",
      summary: "x".repeat(800),
    });
  } finally {
    t.done();
  }
});
