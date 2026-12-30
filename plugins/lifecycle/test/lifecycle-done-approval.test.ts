import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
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

const withoutTries = (state: TaskState | undefined) => {
  const { gateTries: _tries, ...rest } = state ?? ({} as TaskState);
  return rest;
};

type Handler = (event: unknown, ctx: unknown) => unknown;
type SelectOptions = {
  signal?: AbortSignal;
  quickAnswer?: boolean;
  onNote?: (n: string) => void;
  onAgentAnswer?: () => void;
};

interface SelectCall {
  title: string;
  options: string[];
  opts: SelectOptions | undefined;
  answer: (choice: string | undefined, note?: string, byAgent?: boolean) => void;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

const PULL_REQUESTS = [
  { number: 9, url: "https://github.com/o/r/pull/9" },
  { number: 21, url: "https://github.com/o/r/pull/21" },
];

const prJson = (state: string, number: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    number,
    state,
    isDraft: false,
    mergeable: "MERGEABLE",
    statusCheckRollup: [],
    ...extra,
  });

/** A task worktree, a fake `gh` first on PATH and the lifecycle extension loaded. */
async function setUp(
  options: {
    stage?: Stage;
    taskName?: string;
    flags?: Record<string, unknown>;
    reply?: string;
    reviewLog?: string;
    /** The answer of a Done card; merge cards are answered by hand. */
    answerDone?: string | undefined;
    push?: boolean;
  } = {},
) {
  const { stage = "monitor", taskName = "ship it" } = options;
  const main = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-done-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(main, "init", "-q", "-b", "main");
  writeFileSync(join(main, "README.md"), "x\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  const wt = `${main}-wt`;
  git(main, "worktree", "add", "-q", wt, "-b", "pi/ship");
  mkdirSync(join(wt, "openspec"), { recursive: true });
  writeFileSync(join(wt, "openspec", "config.yaml"), "schema: x\n");
  const initial: TaskState = { stage, taskName };
  writeState(wt, initial);
  if (options.reviewLog !== undefined)
    writeFileSync(
      join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "review-log.md"),
      options.reviewLog,
    );

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-done-gh-")));
  const setGh = (reply: string) => {
    if (reply !== "none") writeReplies(bin, reply);
    writeFileSync(
      join(bin, "gh"),
      reply === "none"
        ? `#!/bin/sh\necho 'no pull requests found for branch "pi/ship"' >&2\nexit 1\n`
        : `#!/bin/sh\n${answerScript(bin)}`,
    );
    chmodSync(join(bin, "gh"), 0o755);
  };
  setGh(options.reply ?? prJson("MERGED", 21));

  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
  const bus = new Map<string, ((data: unknown) => void)[]>();
  const emitted: { channel: string; data: unknown; phase: string }[] = [];
  const selects: SelectCall[] = [];
  const sent: { message: { customType?: string; content?: unknown } }[] = [];
  let phase = "start";
  let name: string | undefined;
  let answerDone = options.answerDone;
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      on: (channel: string, listener: (data: unknown) => void) => {
        bus.set(channel, [...(bus.get(channel) ?? []), listener]);
        return () => {};
      },
      emit: (channel: string, data: unknown) => {
        emitted.push({ channel, data, phase });
        for (const listener of bus.get(channel) ?? []) listener(data);
      },
    },
    getSessionName: () => name,
    setSessionName: (value: string) => {
      name = value;
    },
    sendMessage: (message: { customType?: string; content?: unknown }) => {
      sent.push({ message });
    },
    appendEntry: () => {},
    registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
      tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: (flag: string) => options.flags?.[flag],
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const ctx = {
    cwd: wt,
    hasUI: true,
    sessionManager: {
      getEntries: () => [
        {
          type: "custom",
          customType: "lifecycle-role",
          data: { kind: "role", role: "lead", task: taskName },
        },
      ],
      getSessionId: () => "s",
    },
    ui: {
      select: (title: string, opts: string[], dialog?: SelectOptions) =>
        new Promise<string | undefined>((resolve) => {
          const call: SelectCall = {
            title,
            options: opts,
            opts: dialog,
            answer: (choice, note, byAgent) => {
              if (note) dialog?.onNote?.(note);
              if (byAgent) dialog?.onAgentAnswer?.();
              resolve(choice);
            },
          };
          selects.push(call);
          if (!dialog?.quickAnswer) call.answer(answerDone);
        }),
      setStatus: () => {},
    },
  };
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  lifecycle(fakePi as never);
  const fire = async (event: string, leadHandlers = handlers, leadCtx = ctx) => {
    for (const handler of leadHandlers.get(event) ?? []) await handler({ aborted: false }, leadCtx);
    await tick();
  };
  await fire("session_start");
  if (options.push !== false)
    fakePi.events.emit("pi-gui:pull-requests", { sessionId: "s", pullRequests: PULL_REQUESTS });
  const call = async (
    params: Record<string, unknown>,
    leadTools = tools,
    leadCtx = ctx,
  ): Promise<string> => {
    const result = (await leadTools
      .get("set_stage")
      ?.execute("c", params, new AbortController().signal, undefined, leadCtx)) as {
      content: { text: string }[];
    };
    return result.content.map((c) => c.text).join("\n");
  };
  return {
    /** A second lead thread of the same task, as another session of the same worktree. */
    async secondLead() {
      const leadTools = new Map<string, { execute: (...args: unknown[]) => Promise<unknown> }>();
      const leadHandlers = new Map<string, Handler[]>();
      lifecycle({
        ...fakePi,
        on: (event: string, handler: Handler) =>
          leadHandlers.set(event, [...(leadHandlers.get(event) ?? []), handler]),
        registerTool: (tool: { name: string; execute: (...args: unknown[]) => Promise<unknown> }) =>
          leadTools.set(tool.name, tool),
      } as never);
      const leadCtx = {
        ...ctx,
        sessionManager: { ...ctx.sessionManager, getSessionId: () => "s-other" },
      };
      await fire("session_start", leadHandlers, leadCtx);
      return {
        call: (params: Record<string, unknown>) => call(params, leadTools, leadCtx),
        fire: (event: string) => fire(event, leadHandlers, leadCtx),
      };
    },
    wt,
    initial,
    selects,
    sent,
    emitted,
    call,
    fire,
    setGh,
    setPhase: (value: string) => {
      phase = value;
    },
    setAnswerDone: (value: string | undefined) => {
      answerDone = value;
    },
    name: () => name,
    archives: () => emitted.filter((entry) => entry.channel === "pi-gui:archive-task"),
    pendings: () => emitted.filter((entry) => entry.channel === "pi-gui:archive-task-pending"),
    taskDone: () => emitted.filter((entry) => entry.channel === "pi-gui:task-done"),
    restore: () => {
      process.env.PATH = oldPath;
    },
  };
}

const rest = (title: string) => title.split("\n").slice(1).join("\n").trim();

test("a merged pull request without a recorded approval shows the Done card", async () => {
  for (const [answer, archives] of [
    ["Done and archive", 1],
    ["Done, keep open", 0],
  ] as const) {
    const t = await setUp({ answerDone: answer });
    try {
      t.setPhase("set_stage");
      await t.call({ stage: "done", summary: "Ships it." });
      t.setPhase("settled");
      assert.equal(t.selects.length, 1, answer);
      const [card] = t.selects;
      assert.equal(card?.title.split("\n")[0], "PR #21 merged. Mark ship it done?");
      assert.equal(rest(card?.title ?? ""), "[#21](https://github.com/o/r/pull/21)\n\nShips it.");
      assert.deepEqual(card?.options, ["Done and archive", "Done, keep open"]);
      assert.equal(readState(t.wt)?.stage, "done");
      assert.equal(t.archives().length, 0, "not during set_stage");
      await t.fire("agent_settled");
      await t.fire("agent_settled");
      assert.equal(t.archives().length, archives, answer);
      if (archives)
        assert.deepEqual(t.archives()[0], {
          channel: "pi-gui:archive-task",
          data: { sessionId: "s" },
          phase: "settled",
        });
    } finally {
      t.restore();
    }
  }
});

test("archive options emit the pending event and keep-open options do not", async () => {
  const data = { sessionId: "s" };
  for (const [answer, pendings] of [
    ["Done and archive", 1],
    ["Done, keep open", 0],
  ] as const) {
    const t = await setUp({ answerDone: answer });
    try {
      t.setPhase("set_stage");
      await t.call({ stage: "done", summary: "Ships it." });
      const events = t.pendings();
      assert.equal(events.length, pendings, answer);
      for (const event of events) {
        assert.deepEqual(event.data, data);
        assert.equal(event.phase, "set_stage");
      }
    } finally {
      t.restore();
    }
  }

  for (const [choice, pendings] of [
    ["Merge and archive", 1],
    ["Merge, keep open", 0],
  ] as const) {
    const t = await setUp({ reply: prJson("OPEN", 21), answerDone: "Done, keep open" });
    try {
      await t.fire("agent_settled");
      t.setPhase("merge-card");
      t.selects[0]?.answer(choice);
      await tick();
      t.setGh(prJson("MERGED", 21));
      t.setPhase("set_stage");
      await t.call({ stage: "done", summary: "Ships it." });
      const events = t.pendings();
      assert.equal(events.length, pendings, choice);
      for (const event of events) assert.deepEqual(event.data, data);
      if (pendings) {
        assert.deepEqual(
          events.map((event) => event.phase),
          ["set_stage"],
        );
      }
    } finally {
      t.restore();
    }
  }
});

test("a closed Done card approves nothing", async () => {
  const cases = [
    { setup: { answerDone: undefined }, params: { stage: "done", summary: "Ships it." } },
    {
      setup: { stage: "build" as const, reply: "none", answerDone: undefined },
      params: { stage: "done", outcome: "completed", reason: "found it", summary: "Found it." },
    },
  ];
  for (const c of cases) {
    const t = await setUp(c.setup);
    try {
      const before = readState(t.wt);
      const nameBefore = t.name();
      const reply = await t.call(c.params);
      assert.equal(t.selects.length, 1, reply);
      assert.deepEqual(withoutTries(readState(t.wt)), before);
      assert.equal(t.name(), nameBefore);
      assert.equal(t.taskDone().length, 0);
      assert.match(reply, /did not approve/);
    } finally {
      t.restore();
    }
  }
});

test("a merge choice on the merge card approves Done only for its pull request", async () => {
  const first = await setUp({ reply: prJson("OPEN", 21) });
  try {
    await first.fire("agent_settled");
    assert.equal(first.selects.length, 1);
    first.selects[0]?.answer("Merge and archive");
    await tick();
    assert.deepEqual(readState(first.wt)?.mergeApproval, { pr: 21, archive: true });

    const refused = await first.call({ stage: "done", summary: "Ships it." });
    assert.match(refused, /not merged/);
    assert.equal(readState(first.wt)?.stage, "monitor");
    assert.deepEqual(readState(first.wt)?.mergeApproval, { pr: 21, archive: true });
    assert.equal(first.selects.length, 1);

    first.setGh(prJson("MERGED", 21));
    await first.call({ stage: "done", summary: "Ships it." });
    assert.equal(first.selects.length, 1, "no card during set_stage");
    const saved = readState(first.wt);
    assert.equal(saved?.stage, "done");
    assert.equal(saved?.mergeApproval, undefined);
    await first.fire("agent_settled");
    assert.equal(first.archives().length, 1);
    assert.deepEqual(first.archives()[0]?.data, { sessionId: "s" });
  } finally {
    first.restore();
  }

  const second = await setUp({ reply: prJson("OPEN", 21), answerDone: "Done, keep open" });
  try {
    await second.fire("agent_settled");
    second.selects[0]?.answer("Merge, keep open");
    await tick();
    second.setGh(prJson("MERGED", 22));
    await second.call({ stage: "done", summary: "Ships it." });
    assert.equal(second.selects.length, 2);
    assert.equal(second.selects[1]?.title.split("\n")[0], "PR #22 merged. Mark ship it done?");
  } finally {
    second.restore();
  }
});

test("a subtask lead's Done follows from the user's merge choice, not from the workflow lead's", async () => {
  const flags = { "pi-gui-workflow-lead": "wf-1" };
  for (const byAgent of [false, true]) {
    const t = await setUp({ flags, reply: prJson("OPEN", 21), answerDone: "Mark done" });
    try {
      await t.fire("agent_settled");
      assert.equal(t.selects.length, 1);
      t.selects[0]?.answer("Merge and archive", undefined, byAgent);
      await tick();
      t.setGh(prJson("MERGED", 21));
      await t.call({ stage: "done", summary: "Ships it." });
      await t.fire("agent_settled");
      if (byAgent) {
        assert.equal(t.selects.length, 2);
        assert.deepEqual(t.selects[1]?.options, ["Mark done"]);
      } else assert.equal(t.selects.length, 1, "no card after the merge card");
      assert.equal(readState(t.wt)?.stage, "done");
      assert.equal(t.archives().length, 0);
    } finally {
      t.restore();
    }
  }

  const other = await setUp({ flags, stage: "build", reply: "none", answerDone: "Mark done" });
  try {
    await other.call({
      stage: "done",
      outcome: "completed",
      reason: "found it",
      summary: "Found it.",
    });
    assert.equal(other.selects.length, 1);
    assert.deepEqual(other.selects[0]?.options, ["Mark done"]);
    const saved = readState(other.wt);
    assert.equal(saved?.stage, "done");
    assert.equal(saved?.outcome, "completed");
    await other.fire("agent_settled");
    assert.equal(other.archives().length, 0);
  } finally {
    other.restore();
  }
});

const waitFor = async (file: string) => {
  for (let i = 0; i < 100 && !existsSync(file); i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(existsSync(file));
};

test("a second open merge card for an approved pull request sends nothing and keeps the first choice", async () => {
  const t = await setUp({ reply: prJson("OPEN", 21) });
  try {
    const other = await t.secondLead();
    await other.fire("agent_settled");
    await t.fire("agent_settled");
    assert.equal(t.selects.length, 2);
    t.selects[1]?.answer("Merge and archive");
    await tick();
    t.selects[0]?.answer("Merge, keep open", "bump the version");
    await tick();
    assert.equal(t.sent.filter((m) => m.message.customType === "merge-queued").length, 1);
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: true });
  } finally {
    t.restore();
  }
});

test("a merge approval revoked while set_stage runs is not used", { timeout: 10000 }, async () => {
  const t = await setUp({ reply: prJson("OPEN", 21) });
  const entered = join(t.wt, "gate-entered");
  const release = join(t.wt, "gate-release");
  let stale: Promise<string> | undefined;
  try {
    const other = await t.secondLead();
    await other.fire("agent_settled");
    await t.fire("agent_settled");
    assert.equal(t.selects.length, 2);
    t.selects[1]?.answer("Merge and archive");
    await tick();
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: true });
    const gh = join(process.env.PATH!.split(delimiter)[0]!, "gh");
    writeFileSync(
      gh,
      `#!/bin/sh
  touch '${entered}'
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    [ -e '${release}' ] && break
    sleep 0.1
  done
printf '%s\n' '{"state":"MERGED","number":21}'
`,
    );
    stale = t.call({ stage: "done", summary: "Ships it." });
    await waitFor(entered);
    t.selects[0]?.answer("Not yet");
    await tick();
    assert.equal(readState(t.wt)?.mergeApproval, undefined);
    writeFileSync(release, "go");
    const reply = await stale;
    await t.fire("agent_settled");
    assert.equal(readState(t.wt)?.stage, "monitor", `stale call's reply: ${reply}`);
    assert.match(reply, /The task changed while this call was running/);
    assert.equal(t.archives().length, 0);
  } finally {
    writeFileSync(release, "go");
    await stale?.catch(() => undefined);
    t.restore();
  }
});

test("an ending changed while a recap runs is not undone", { timeout: 10000 }, async () => {
  const t = await setUp({ stage: "build", reply: "none", answerDone: "Done, keep open" });
  const gh = join(process.env.PATH!.split(delimiter)[0]!, "gh");
  const entered = join(t.wt, "gate-entered");
  const release = join(t.wt, "gate-release");
  let stale: Promise<string> | undefined;
  try {
    await t.call({ stage: "done", outcome: "closed", reason: "dropped", summary: "Closed." });
    assert.equal(readState(t.wt)?.outcome, "closed");
    writeFileSync(
      gh,
      `#!/bin/sh
if [ ! -e '${entered}' ]; then
  touch '${entered}'
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    [ -e '${release}' ] && break
    sleep 0.1
  done
fi
printf '%s\n' '{"state":"CLOSED"}'
`,
    );
    const other = await t.secondLead();
    stale = other.call({
      stage: "done",
      outcome: "closed",
      reason: "old ending",
      summary: "Recap only.",
    });
    await waitFor(entered);
    t.setAnswerDone("Change ending");
    await t.call({ stage: "done", outcome: "completed", reason: "finished" });
    assert.equal(readState(t.wt)?.outcome, "completed");
    writeFileSync(release, "go");
    const reply = await stale;
    assert.equal(t.selects.length, 2, "initial Done card and one Change ending card");
    assert.equal(readState(t.wt)?.outcome, "completed", `stale recap's reply: ${reply}`);
    assert.match(reply, /The task changed while this call was running/);
  } finally {
    writeFileSync(release, "go");
    await stale?.catch(() => undefined);
    t.restore();
  }
});

const mergeNotices = (t: { emitted: { channel: string; data: unknown }[] }) =>
  t.emitted.filter((entry) => entry.channel === "pi-gui:merge-notice");

test("a lead-decided merge puts its merge line in the first Done card", async () => {
  const t = await setUp({ answerDone: undefined });
  try {
    writeState(t.wt, {
      stage: "monitor",
      taskName: "ship it",
      mergeApproval: { pr: 21, archive: false, by: "lead" },
    });
    const params = { stage: "done", summary: "Ships it.\nMore detail." };
    await t.call(params);
    await t.call(params);
    const other = await t.secondLead();
    await other.call(params);
    assert.equal(mergeNotices(t).length, 0);
    assert.equal(t.selects.length, 3);
    const [first, second, third] = t.selects;
    assert.equal(
      first?.title.split("\n")[0],
      "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?",
    );
    assert.equal((first?.opts as { alwaysNotify?: boolean }).alwaysNotify, true);
    for (const card of [second, third]) {
      assert.equal(card?.title.split("\n")[0], "PR #21 merged. Mark ship it done?");
      assert.equal((card?.opts as { alwaysNotify?: boolean }).alwaysNotify, undefined);
    }
  } finally {
    t.restore();
  }
});

test("a workflow merge sends one merge notice", async () => {
  const t = await setUp({
    flags: { "pi-gui-workflow-lead": "wf-1" },
    reply: prJson("OPEN", 21),
    answerDone: undefined,
  });
  try {
    await t.fire("agent_settled");
    t.selects[0]?.answer("Merge, keep open", undefined, true);
    await tick();
    assert.deepEqual(readState(t.wt)?.mergeApproval, { pr: 21, archive: false, by: "agent" });
    assert.equal(mergeNotices(t).length, 0);
    t.setGh(prJson("MERGED", 21));
    await t.call({ stage: "done", summary: "Ships it." });
    assert.equal(mergeNotices(t).length, 1, "before the first Done card is answered");
    await t.call({ stage: "done", summary: "Ships it." });
    assert.deepEqual(
      mergeNotices(t).map((entry) => entry.data),
      [
        {
          sessionId: "s",
          body: "PR #21 merged into main by the workflow lead's decision. Ships it.",
        },
      ],
    );
    assert.equal(t.selects.length, 3);
    for (const card of t.selects.slice(1)) {
      assert.equal(card.title.split("\n")[0], "PR #21 merged. Mark ship it done?");
      assert.equal((card.opts as { alwaysNotify?: boolean }).alwaysNotify, undefined);
    }
  } finally {
    t.restore();
  }
});

test("a merge the user approved is not announced", async () => {
  const first = await setUp({ reply: prJson("OPEN", 21) });
  try {
    await first.fire("agent_settled");
    first.selects[0]?.answer("Merge, keep open");
    await tick();
    first.setGh(prJson("MERGED", 21));
    await first.call({ stage: "done", summary: "Ships it." });
    assert.equal(mergeNotices(first).length, 0);
  } finally {
    first.restore();
  }

  const second = await setUp({ answerDone: "Done, keep open" });
  try {
    await second.call({ stage: "done", summary: "Ships it." });
    assert.equal(mergeNotices(second).length, 0);
    assert.equal(second.selects[0]?.title.split("\n")[0], "PR #21 merged. Mark ship it done?");
    assert.equal((second.selects[0]?.opts as { alwaysNotify?: boolean }).alwaysNotify, undefined);
  } finally {
    second.restore();
  }
});

test("concurrent leads announce a merge once", async () => {
  const t = await setUp({ answerDone: undefined });
  try {
    writeState(t.wt, {
      stage: "monitor",
      taskName: "ship it",
      mergeApproval: { pr: 21, archive: false, by: "lead" },
    });
    const other = await t.secondLead();
    const params = { stage: "done", summary: "Ships it." };
    await Promise.all([t.call(params), other.call(params)]);
    assert.equal(t.selects.length, 2);
    const marked = t.selects.filter(
      (card) => (card.opts as { alwaysNotify?: boolean }).alwaysNotify === true,
    );
    assert.equal(marked.length, 1);
    assert.equal(mergeNotices(t).length, 0);
  } finally {
    t.restore();
  }
});

test("concurrent leads announce a merge once after Done", async () => {
  const t = await setUp({ answerDone: "Done, keep open" });
  try {
    writeState(t.wt, {
      stage: "monitor",
      taskName: "ship it",
      mergeApproval: { pr: 21, archive: false, by: "lead" },
    });
    const other = await t.secondLead();
    const params = { stage: "done", summary: "Ships it." };
    await Promise.all([t.call(params), other.call(params)]);
    const marked = t.selects.filter(
      (card) => (card.opts as { alwaysNotify?: boolean }).alwaysNotify === true,
    );
    assert.equal(marked.length, 1);
    assert.equal(mergeNotices(t).length, 0);
  } finally {
    t.restore();
  }
});
