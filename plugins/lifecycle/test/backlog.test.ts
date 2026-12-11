import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  finishBacklogTask,
  hasBacklog,
  setUpBacklog,
  type BacklogFinish,
  type TaskEnding,
  type ToolCaller,
} from "../src/backlog.ts";
import type { Exec, ExecResult } from "../src/exec.ts";

const ok: ExecResult = { code: 0, stdout: "", stderr: "" };
function fake(answers: Record<string, Partial<ExecResult>>, calls: string[]): Exec {
  return async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    calls.push(line);
    const key = Object.keys(answers).find((k) => line.startsWith(k));
    return { ...ok, ...(key ? answers[key] : {}) };
  };
}
const folder = () => mkdtempSync(join(tmpdir(), "lifecycle-backlog-"));

test("a project has a backlog when one of Backlog.md's config files exists", () => {
  const dir = folder();
  assert.equal(hasBacklog(dir), false);
  mkdirSync(join(dir, "backlog"));
  writeFileSync(join(dir, "backlog", "config.yml"), "project_name: x\n");
  assert.equal(hasBacklog(dir), true);
  const other = folder();
  writeFileSync(join(other, "backlog.config.yml"), "project_name: x\n");
  assert.equal(hasBacklog(other), true);
});

test("setting up a backlog in a git repository initialises it, turns on auto-commit and commits only the backlog folder", async () => {
  const calls: string[] = [];
  const r = await setUpBacklog({ dir: "/repo", name: "my repo", git: true }, fake({}, calls));
  assert.deepEqual(r, { ok: true, failures: [] });
  assert.deepEqual(calls, [
    "backlog init my repo --defaults --integration-mode none",
    "backlog config set autoCommit true",
    "backlog config set remoteOperations false",
    "git add -- backlog",
    "git commit -m chore: set up Backlog.md -- backlog",
  ]);
});

test("setting up a backlog in a folder that is not a git repository skips git", async () => {
  const calls: string[] = [];
  const r = await setUpBacklog({ dir: "/notes", name: "notes", git: false }, fake({}, calls));
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [
    "backlog init notes --defaults --integration-mode none --no-git",
    "backlog config set remoteOperations false",
  ]);
});

test("a failed initialisation is reported with the tool's output and nothing else runs", async () => {
  const calls: string[] = [];
  const r = await setUpBacklog(
    { dir: "/repo", name: "x", git: true },
    fake({ "backlog init": { code: 1, stderr: "backlog: command not found" } }, calls),
  );
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /command not found/);
  assert.equal(calls.length, 1);
});

test("a commit that fails is reported but the backlog still counts as set up", async () => {
  const r = await setUpBacklog(
    { dir: "/repo", name: "x", git: true },
    fake({ "git commit": { code: 1, stderr: "nothing to commit" } }, []),
  );
  assert.equal(r.ok, true);
  assert.match(r.failures.join("\n"), /could not be committed/i);
});

const VIEW = "mcp__backlog__task_view";
const EDIT = "mcp__backlog__task_edit";
const viewText = (status: string, notes = "") =>
  `File: backlog/tasks/task-77 - Thing.md\n\nTask TASK-77 - Thing\n==================================================\n\nStatus: \u25CB ${status}\nCreated: 2026-01-01\n\nDescription:\n--------------------------------------------------\nx\n${notes ? `\nImplementation Notes:\n--------------------------------------------------\n${notes}\n` : ""}`;
const reply = (text: string, isError = false) => ({
  isError,
  result: { content: [{ type: "text", text }] },
});

function caller(answers: Record<string, ReturnType<typeof reply>>, tools: string[] = [VIEW, EDIT]) {
  const calls: { name: string; args: unknown }[] = [];
  const c: ToolCaller = {
    tools: tools.map((name) => ({ name })),
    executeTool: async (name, args) => {
      calls.push({ name, args });
      const id = (args as { id?: unknown }).id;
      if (name === VIEW && id !== "TASK-77") return reply(`Task ${String(id)} not found.`, true);
      return answers[name] ?? reply(`Tool ${name} not found`, true);
    },
  };
  return { c, calls };
}
const ghFake =
  (calls: string[] = []): Exec =>
  async (cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    return { ...ok, stdout: '{"number":65,"url":"https://example.invalid/pull/65"}' };
  };
function finish(ending: TaskEnding, extra: Partial<BacklogFinish> = {}): BacklogFinish {
  const dir = folder();
  mkdirSync(join(dir, "backlog"));
  writeFileSync(join(dir, "backlog", "config.yml"), "project_name: x\n");
  return {
    backlogDir: dir,
    worktree: "/wt",
    id: "TASK-77",
    ending,
    taskName: "Fix pnpm check",
    ...extra,
  };
}

test("a merged task sets its backlog task to done with the pull request in the final summary", async () => {
  const { c, calls } = caller({ [VIEW]: reply(viewText("To Do")), [EDIT]: reply("ok") });
  const gh: string[] = [];
  const line = await finishBacklogTask(finish("merged"), c, ghFake(gh));
  assert.equal(line, "Backlog task TASK-77: set to Done with a final summary.");
  assert.deepEqual(gh, ["gh pr view --json number,url"]);
  assert.deepEqual(calls[0], { name: VIEW, args: { id: "TASK-77" } });
  assert.deepEqual(calls[1], {
    name: EDIT,
    args: {
      id: "TASK-77",
      status: "Done",
      finalSummary: "Merged in pull request #65: https://example.invalid/pull/65",
    },
  });
});

test("a completed task sets its backlog task to done with the reason in the final summary", async () => {
  const { c, calls } = caller({ [VIEW]: reply(viewText("In Progress")), [EDIT]: reply("ok") });
  await finishBacklogTask(finish("completed", { reason: "The spike works" }), c, ghFake());
  assert.deepEqual(calls[1], {
    name: EDIT,
    args: {
      id: "TASK-77",
      status: "Done",
      finalSummary: "Completed without a merge: The spike works",
    },
  });
});

test("a closed task leaves its backlog task open and appends a drop note", async () => {
  const { c, calls } = caller({ [VIEW]: reply(viewText("To Do")), [EDIT]: reply("ok") });
  const line = await finishBacklogTask(
    finish("closed", { reason: "The approach failed" }),
    c,
    ghFake(),
  );
  assert.equal(line, "Backlog task TASK-77: left open, note added.");
  assert.deepEqual(calls[1], {
    name: EDIT,
    args: {
      id: "TASK-77",
      notesAppend: ['Lifecycle task "Fix pnpm check" was dropped: The approach failed'],
    },
  });

  const longer = caller({
    [VIEW]: reply(
      viewText("To Do", 'Lifecycle task "Fix pnpm check" was dropped: The approach failed first'),
    ),
    [EDIT]: reply("ok"),
  });
  const again = await finishBacklogTask(
    finish("closed", { reason: "The approach failed" }),
    longer.c,
    ghFake(),
  );
  assert.equal(again, "Backlog task TASK-77: left open, note added.");
  assert.deepEqual(longer.calls[1], {
    name: EDIT,
    args: {
      id: "TASK-77",
      notesAppend: ['Lifecycle task "Fix pnpm check" was dropped: The approach failed'],
    },
  });

  const multi = caller({ [VIEW]: reply(viewText("To Do")), [EDIT]: reply("ok") });
  await finishBacklogTask(
    finish("closed", { reason: "needs a redesign\n\nThe spike did not work" }),
    multi.c,
    ghFake(),
  );
  assert.deepEqual(multi.calls[1], {
    name: EDIT,
    args: {
      id: "TASK-77",
      notesAppend: [
        'Lifecycle task "Fix pnpm check" was dropped: needs a redesign The spike did not work',
      ],
    },
  });
});

test("a backlog task already done or already noted is left unchanged", async () => {
  for (const ending of ["merged", "completed", "closed"] as const) {
    const { c, calls } = caller({ [VIEW]: reply(viewText("Done")), [EDIT]: reply("ok") });
    const line = await finishBacklogTask(finish(ending, { reason: "why" }), c, ghFake());
    assert.match(line, /^Backlog task TASK-77: already Done, left unchanged\.$/);
    assert.equal(calls.length, 1);
  }
  const note = 'Lifecycle task "Fix pnpm check" was dropped: why';
  const { c, calls } = caller({
    [VIEW]: reply(viewText("To Do", note)),
    [EDIT]: reply("ok"),
  });
  const line = await finishBacklogTask(finish("closed", { reason: "why" }), c, ghFake());
  assert.match(line, /left unchanged/);
  assert.equal(calls.length, 1);

  const notes: string[] = [];
  const stateful: ToolCaller = {
    tools: [{ name: VIEW }, { name: EDIT }],
    executeTool: async (name, args) => {
      if (name === EDIT) {
        notes.push(...((args as { notesAppend?: string[] }).notesAppend ?? []));
        return reply("ok");
      }
      return reply(viewText("To Do", notes.join("\n\n")));
    },
  };
  const repeated = finish("closed", { reason: "needs a redesign\nThe spike did not work" });
  assert.equal(
    await finishBacklogTask(repeated, stateful, ghFake()),
    "Backlog task TASK-77: left open, note added.",
  );
  assert.equal(
    await finishBacklogTask(repeated, stateful, ghFake()),
    "Backlog task TASK-77: left open, the drop note is already there, left unchanged.",
  );
  assert.equal(notes.length, 1);
});

test("backlog problems are reported as skipped and never thrown", async () => {
  const skipped = /^Backlog task TASK-77: skipped,/;
  const noTools = caller({}, []);
  const noBacklog: BacklogFinish = { ...finish("merged"), backlogDir: folder() };
  const a = await finishBacklogTask(noBacklog, noTools.c, ghFake());
  assert.match(a, skipped);
  assert.match(a, /no backlog/);
  const b = await finishBacklogTask(finish("merged"), noTools.c, ghFake());
  assert.match(b, skipped);
  assert.match(b, /not connected/);

  const missing = caller({ [VIEW]: reply("Task TASK-77 not found.", true) });
  const c = await finishBacklogTask(finish("merged"), missing.c, ghFake());
  assert.match(c, skipped);
  assert.match(c, /Task TASK-77 not found\./);

  const noStatus = caller({ [VIEW]: reply("Task TASK-77 - Thing\n"), [EDIT]: reply("ok") });
  assert.equal(
    await finishBacklogTask(finish("merged"), noStatus.c, ghFake()),
    "Backlog task TASK-77: skipped, its status could not be read.",
  );
  assert.deepEqual(noStatus.calls, [{ name: VIEW, args: { id: "TASK-77" } }]);

  const editFails = caller({
    [VIEW]: reply(viewText("To Do")),
    [EDIT]: reply("edit failed", true),
  });
  for (const ending of ["merged", "closed"] as const) {
    const d = await finishBacklogTask(finish(ending, { reason: "r" }), editFails.c, ghFake());
    assert.match(d, skipped);
    assert.match(d, /edit failed/);
  }

  const throws: ToolCaller = {
    tools: [{ name: VIEW }, { name: EDIT }],
    executeTool: async () => {
      throw new Error("boom");
    },
  };
  assert.match(await finishBacklogTask(finish("merged"), throws, ghFake()), skipped);

  const badGh = caller({ [VIEW]: reply(viewText("To Do")), [EDIT]: reply("ok") });
  const failingGh: Exec = async () => ({ code: 1, stdout: "", stderr: "no pr" });
  await finishBacklogTask(finish("merged"), badGh.c, failingGh);
  assert.deepEqual(
    (badGh.calls[1].args as { finalSummary: string }).finalSummary,
    "Merged in this task's pull request.",
  );
});
