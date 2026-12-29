import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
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
import { writeState, type TaskState } from "../src/state.ts";

function worktree(backlogIn: "primary" | "worktree" = "primary"): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-backlog-")));
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(dir, "init", "-q", "-b", "main");
  mkdirSync(join(dir, "openspec"));
  writeFileSync(join(dir, "openspec", "config.yaml"), "schema: spec-driven\n");
  git(dir, "add", ".");
  git(dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "init");
  const wt = `${dir}-wt`;
  git(dir, "worktree", "add", "-q", wt, "-b", "pi/task");
  const place = backlogIn === "primary" ? dir : wt;
  mkdirSync(join(place, "backlog"));
  writeFileSync(join(place, "backlog", "config.yml"), "project_name: t\n");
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

const UNDERSTANDING = "**Here's my understanding of what you want:**\nFor the user.";
const CONFIRM = "Does this capture what you want?";

function load(
  cwd: string,
  answers: (string | undefined)[] = [],
  onCard?: () => void,
  understandingAnswers: (string | undefined)[] = [],
) {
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
      events: { on: () => () => {}, emit: () => true },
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
        onCard?.();
        if (title.startsWith(CONFIRM))
          return understandingAnswers.length ? understandingAnswers.shift() : "Yes, that's right";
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
    backlogCards: () => cards.filter((card) => card.title.startsWith("File a backlog task")),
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

function rawState(wt: string): string {
  return readFileSync(join(wt, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"), "utf8");
}

function stateFile(wt: string): string {
  const { gateTries: _tries, ...rest } = JSON.parse(rawState(wt)) as Record<string, unknown>;
  return JSON.stringify(rest);
}

function state(wt: string): TaskState {
  return JSON.parse(rawState(wt)) as TaskState;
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
  const reply = await app.setStage({
    stage: "design",
    understanding: UNDERSTANDING,
    change: "fix-x",
  });
  assert.equal(app.backlogCards().length, 1);
  assert.equal(
    app.backlogCards()[0].title.split("\n")[0],
    'File a backlog task for "Fix pnpm check"?',
  );
  assert.deepEqual(app.backlogCards()[0].options, [FILE, SKIP]);
  assert.match(reply, /Stage stays discuss/);
  for (const word of ["task_create", "dependencies", "Related tasks:", "backlog_task"])
    assert.ok(reply.includes(word), word);
  assert.equal(stateFile(wt), before);
  assert.equal(state(wt).stage, "discuss");
});

test("declining the backlog task moves to design and is not asked again", async () => {
  const wt = worktree();
  const app = await lead(wt, [SKIP]);
  assert.match(
    await app.setStage({ stage: "design", understanding: UNDERSTANDING, change: "fix-x" }),
    /Stage is now design/,
  );
  assert.equal(app.backlogCards().length, 1);
  assert.equal(state(wt).stage, "design");
  assert.equal(state(wt).backlogOffer, "declined");
  assert.match(await app.setStage({ stage: "discuss" }), /Stage is now discuss/);
  assert.match(
    await app.setStage({ stage: "design", understanding: UNDERSTANDING }),
    /Stage is now design/,
  );
  assert.equal(app.backlogCards().length, 1);
});

test("closing the backlog task card keeps the stage at discuss", async () => {
  const wt = worktree();
  const app = await lead(wt, [undefined]);
  const before = stateFile(wt);
  const reply = await app.setStage({
    stage: "design",
    understanding: UNDERSTANDING,
    change: "fix-x",
  });
  assert.match(reply, /Stage stays discuss/);
  assert.equal(app.backlogCards().length, 1);
  assert.match(reply, /act on that reply/);
  assert.match(reply, /wait for them/);
  assert.equal(stateFile(wt), before);
});

test("no backlog task card when a task is passed, recorded, or the task ends", async () => {
  const passed = await lead(worktree(), []);
  assert.match(
    await passed.setStage({
      stage: "design",
      understanding: UNDERSTANDING,
      change: "fix-x",
      backlog_task: "TASK-77",
    }),
    /Stage is now design/,
  );
  assert.equal(passed.backlogCards().length, 0);

  const recordedWt = worktree();
  const recorded = await lead(recordedWt, []);
  await recorded.setStage({ stage: "discuss", backlog_task: "TASK-77" });
  assert.match(
    await recorded.setStage({ stage: "design", understanding: UNDERSTANDING, change: "fix-x" }),
    /Stage is now design/,
  );
  assert.equal(recorded.backlogCards().length, 0);

  const endingWt = worktree();
  const ending = await lead(endingWt, ["Done, keep open"]);
  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-gh-")));
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho 'no pull requests found for branch "pi/task"' >&2\nexit 1\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${oldPath}`;
  try {
    const reply = await ending.setStage({
      stage: "done",
      outcome: "closed",
      reason: "dropped",
      summary: "Dropped.",
    });
    assert.match(reply, /Stage is now done/);
  } finally {
    process.env.PATH = oldPath;
  }
  assert.equal(state(endingWt).stage, "done");
  assert.equal(state(endingWt).outcome, "closed");
  assert.equal(ending.backlogCards().length, 0);
  assert.deepEqual(
    ending.cards.map((card) => card.title.split("\n")[0]),
    ["Close Fix pnpm check?"],
  );
});

test("no backlog task card in a project without a backlog", async () => {
  const wt = worktree("worktree");
  const app = await lead(wt, []);
  assert.match(
    await app.setStage({ stage: "design", understanding: UNDERSTANDING, change: "fix-x" }),
    /Stage is now design/,
  );
  assert.equal(app.backlogCards().length, 0);
  assert.equal("backlogOffer" in state(wt), false);
});

test("the backlog task card title stays on one line for a multiline task name", async () => {
  const app = load(worktree(), [SKIP]);
  await app.firstMessage("Let's fix the pnpm check.");
  await app.setStage({ stage: "discuss", task_name: "Fix check\nfirst run" });
  await app.setStage({ stage: "design", understanding: UNDERSTANDING, change: "fix-x" });
  assert.equal(
    app.backlogCards()[0].title.split("\n")[0],
    'File a backlog task for "Fix check first run"?',
  );
});

test("a backlog task recorded while the card is open is kept", async () => {
  const wt = worktree();
  const app = load(wt, [SKIP], () => writeState(wt, { ...state(wt), backlogTask: "TASK-77" }));
  await app.firstMessage("Let's fix the pnpm check.");
  await app.setStage({ stage: "discuss", task_name: "Fix pnpm check" });
  const reply = await app.setStage({
    stage: "design",
    understanding: UNDERSTANDING,
    change: "fix-x",
  });
  assert.match(reply, /The task changed while this call was running/);
  assert.equal(state(wt).backlogTask, "TASK-77");
  assert.equal(state(wt).stage, "discuss");
  assert.equal("backlogOffer" in state(wt), false);
});

test("the backlog task card comes before the understanding card and its decline is kept", async () => {
  const wt = worktree();
  let renameOnCard = false;
  const app = load(
    wt,
    [FILE, SKIP, undefined],
    () => {
      if (renameOnCard) writeState(wt, { ...state(wt), taskName: "Renamed" });
    },
    ["No, needs changes", "Yes, that's right"],
  );
  await app.firstMessage("Let's fix the pnpm check.");
  await app.setStage({ stage: "discuss", task_name: "Fix pnpm check" });
  const call = () =>
    app.setStage({ stage: "design", change: "fix-x", understanding: UNDERSTANDING });
  const titles = () => app.cards.map((card) => card.title.split("\n")[0]);

  await call();
  assert.deepEqual(titles(), ['File a backlog task for "Fix pnpm check"?']);

  app.cards.length = 0;
  renameOnCard = true;
  const second = await call();
  renameOnCard = false;
  assert.deepEqual(titles(), ['File a backlog task for "Fix pnpm check"?', CONFIRM]);
  assert.match(second, /Stage stays discuss/);
  assert.equal(state(wt).stage, "discuss");
  assert.equal(state(wt).backlogOffer, "declined");
  assert.equal("understanding" in state(wt), false);
  assert.equal(state(wt).taskName, "Renamed");
  assert.equal("change" in state(wt), false);

  app.cards.length = 0;
  assert.match(await call(), /Stage is now design/);
  assert.deepEqual(titles(), [CONFIRM]);

  const switched = worktree();
  let cardsSeen = 0;
  const other = load(
    switched,
    [SKIP],
    () => {
      cardsSeen += 1;
      if (cardsSeen === 2) writeState(switched, { ...state(switched), change: "other" });
    },
    ["No, needs changes"],
  );
  await other.firstMessage("Let's fix the pnpm check.");
  await other.setStage({ stage: "discuss", task_name: "Fix pnpm check" });
  await other.setStage({ stage: "design", change: "fix-x", understanding: UNDERSTANDING });
  assert.equal(cardsSeen, 2);
  assert.equal(state(switched).change, "other");
  assert.equal("backlogOffer" in state(switched), false);
});
