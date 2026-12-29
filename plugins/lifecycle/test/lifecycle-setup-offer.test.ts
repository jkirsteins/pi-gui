import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createLifecycle } from "../extensions/lifecycle.ts";
import { nodeExec, type Exec } from "../src/exec.ts";
import { readState } from "../src/state.ts";

const PLUGIN_ROOT = fileURLToPath(new URL("..", import.meta.url));
const prompt = (name: string) =>
  readFileSync(join(PLUGIN_ROOT, "prompts", `${name}.md`), "utf8").trim();

const SETUP_OPTION = "Set up OpenSpec and the lifecycle (recommended)";
const CONTINUE_OPTION = "Continue without the lifecycle";
const RETRY_OPTION = "Retry setup";
const SKIP_HOOKS_OPTION = "Commit without hooks";
const OFF_STATUS = "Lifecycle off: no OpenSpec in this project";
const OFF_HEADING = prompt("no-lifecycle").split("\n")[0] ?? "";
const BASE_PROMPT = "BASE SYSTEM PROMPT";

/** Passes git through and answers `openspec` the way `openspec init --tools none` 2.3.0 does. */
const standIn: Exec = async (cmd, args, options) => {
  if (cmd !== "openspec") return nodeExec(cmd, args, options);
  if (args[0] === "--version") return { code: 0, stdout: "2.3.0\n", stderr: "" };
  for (const file of [
    "openspec/config.yaml",
    "openspec/specs/.gitkeep",
    "openspec/changes/archive/.gitkeep",
  ]) {
    mkdirSync(dirname(join(options.cwd, file)), { recursive: true });
    writeFileSync(join(options.cwd, file), file.endsWith(".yaml") ? "schema: spec-driven\n" : "");
  }
  return { code: 0, stdout: "", stderr: "" };
};

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** A git project without OpenSpec, and a way to make task worktrees from its current HEAD. */
function project() {
  const primary = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-setup-offer-")));
  git(primary, "init", "-q", "-b", "main");
  git(primary, "config", "user.name", "t");
  git(primary, "config", "user.email", "t@example.invalid");
  git(primary, "config", "commit.gpgsign", "false");
  writeFileSync(join(primary, "README.md"), "# Project\n");
  git(primary, "add", ".");
  git(primary, "commit", "-q", "-m", "start");
  let count = 0;
  return {
    primary,
    worktree(): string {
      count += 1;
      const path = `${primary}-task-${count}`;
      git(primary, "worktree", "add", "-q", "-b", `task-${count}`, path, "HEAD");
      return path;
    },
    declined(): string | undefined {
      try {
        return git(primary, "config", "--local", "--get", "lifecycle.setup");
      } catch {
        return undefined;
      }
    },
  };
}

type Handler = (event: unknown, ctx: unknown) => unknown;
type Answer = string | undefined;
interface Card {
  question: string;
  options: string[];
  answer: (value: Answer) => void;
}
interface RunResult {
  systemPrompt?: string;
  message?: { content: string };
}
interface Tool {
  name: string;
  execute: (...args: unknown[]) => Promise<{ content: { text: string }[] }>;
}

let sessions = 0;

/** Runs the real lifecycle extension in one thread with a fake pi. */
async function startThread(cwd: string, options: { hasUI?: boolean; confirm?: boolean } = {}) {
  const handlers = new Map<string, Handler[]>();
  const emit = async (event: string, payload: unknown) => {
    let result: unknown;
    for (const handler of handlers.get(event) ?? [])
      result = (await handler(payload, ctx)) ?? result;
    return result;
  };
  const tools = new Map<string, Tool>();
  const entries: { customType: string; data: unknown }[] = [];
  const statuses: (string | undefined)[] = [];
  const cards: Card[] = [];
  const confirms: string[] = [];
  let aborts = 0;
  const pi = {
    on: (name: string, handler: Handler) =>
      handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    sendMessage: () => {},
    registerTool: (tool: Tool) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    setModel: async () => true,
    getThinkingLevel: () => "medium",
    setThinkingLevel: () => {},
    getFlag: () => undefined,
    registerMcpServer: () => undefined,
    unregisterMcpServer: () => undefined,
    appendEntry: (customType: string, data: unknown) => entries.push({ customType, data }),
    getSessionName: () => undefined,
    setSessionName: () => undefined,
    events: { on: () => () => {}, emit: () => undefined },
  };
  sessions += 1;
  const sessionId = `session-${sessions}`;
  const ctx = {
    cwd,
    hasUI: options.hasUI ?? true,
    signal: undefined,
    abort: () => {
      aborts += 1;
    },
    model: undefined,
    sessionManager: {
      getSessionId: () => sessionId,
      getEntries: () => [],
      buildSessionProjection: () => ({ messages: [] }),
    },
    modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) },
    ui: {
      setStatus: (_key: string, value: string | undefined) => statuses.push(value),
      select: (question: string, labels: string[]) =>
        new Promise<Answer>((resolve) =>
          cards.push({ question, options: labels, answer: resolve }),
        ),
      confirm: async (title: string) => {
        confirms.push(title);
        return options.confirm ?? true;
      },
    },
  };
  createLifecycle(PLUGIN_ROOT, { setupExec: standIn })(pi as never);
  await emit("session_start", {});
  return {
    cards,
    statuses,
    entries,
    confirms,
    get aborts() {
      return aborts;
    },
    async toolCall(
      toolName: string,
    ): Promise<{ block?: boolean; terminate?: boolean } | undefined> {
      return (await emit("tool_call", {
        type: "tool_call",
        toolName,
        toolCallId: "t",
        input: {},
      })) as { block?: boolean; terminate?: boolean } | undefined;
    },
    /** The user sends a message: the input event, then the run's start. */
    send(text: string): Promise<RunResult> {
      return (async () => {
        await emit("input", { type: "input", text, source: "interactive" });
        return ((await emit("before_agent_start", {
          type: "before_agent_start",
          messageType: "user",
          prompt: text,
          systemPrompt: BASE_PROMPT,
        })) ?? {}) as RunResult;
      })();
    },
    async tool(name: string): Promise<string> {
      const tool = tools.get(name);
      assert.ok(tool, `tool ${name} is registered`);
      const result = await tool.execute("call", {}, undefined, undefined, ctx);
      return result.content.map((c) => c.text).join("\n");
    },
  };
}

type Thread = Awaited<ReturnType<typeof startThread>>;

async function waitForCard(thread: Thread, count = 1): Promise<Card> {
  for (let i = 0; i < 200 && thread.cards.length < count; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  const card = thread.cards[count - 1];
  assert.ok(card, "a setup card is shown");
  return card;
}

/** Sends the first message and answers the setup card. */
async function answerFirst(thread: Thread, answer: Answer): Promise<RunResult> {
  const run = thread.send("Add a dark mode toggle.");
  (await waitForCard(thread)).answer(answer);
  return run;
}

function assertOff(result: RunResult, label: string): void {
  const system = result.systemPrompt ?? "";
  assert.ok(system.includes(OFF_HEADING), `${label}: told the lifecycle is off`);
  assert.ok(!system.includes(prompt("always")), `${label}: no lifecycle rules`);
}

test("a task-worktree thread without OpenSpec is told the lifecycle is off and shows it in its status line", async () => {
  const p = project();
  const thread = await startThread(p.worktree());
  assert.equal(thread.statuses.at(-1), OFF_STATUS, "marked as soon as the thread starts");
  const result = await answerFirst(thread, CONTINUE_OPTION);
  const system = result.systemPrompt ?? "";
  assertOff(result, "worktree thread");
  const off = prompt("no-lifecycle");
  assert.ok(system.includes(off));
  assert.match(off, /lifecycle is off/i);
  assert.match(off, /no OpenSpec/);
  assert.match(off, /stages/);
  assert.match(off, /edit guard/);
  assert.match(off, /always-push/);
  assert.match(off, /`lifecycle_setup`/);
  assert.equal(thread.statuses.at(-1), OFF_STATUS);
});

test("threads in the primary checkout or outside git are not told about the lifecycle and get no card", async () => {
  const p = project();
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-no-git-")));
  for (const [label, cwd] of [
    ["primary checkout", p.primary],
    ["outside git", outside],
  ] as const) {
    const thread = await startThread(cwd);
    const result = await thread.send("Add a dark mode toggle.");
    assert.ok(
      !(result.systemPrompt ?? "").includes(OFF_HEADING),
      `${label}: no lifecycle-off section`,
    );
    assert.ok(
      thread.statuses.every((status) => !status?.includes("Lifecycle")),
      `${label}: no lifecycle marker`,
    );
    assert.equal(thread.cards.length, 0, `${label}: no card`);
  }
});

test("the setup card recommends the setup first and says what the thread runs without", async () => {
  const p = project();
  const thread = await startThread(p.worktree());
  let started = false;
  const run = thread.send("Add a dark mode toggle.").then((result) => {
    started = true;
    return result;
  });
  const card = await waitForCard(thread);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(started, false, "the run waits for the answer");
  assert.deepEqual(card.options, [SETUP_OPTION, CONTINUE_OPTION]);
  assert.match(card.question, /set up/i);
  assert.match(card.question, /stages/);
  assert.match(card.question, /edit guard/);
  assert.match(card.question, /always-push/);
  card.answer(CONTINUE_OPTION);
  await run;
  assert.equal(started, true);
});

test("declining is remembered for the project and later threads get no card", async () => {
  const p = project();
  const first = await startThread(p.worktree());
  assertOff(await answerFirst(first, CONTINUE_OPTION), "the declining thread");
  assert.equal(p.declined(), "declined");
  assert.ok(!existsSync(join(p.primary, "openspec")));

  const later = await startThread(p.worktree());
  const result = await later.send("Fix the login bug.");
  assert.equal(later.cards.length, 0, "the later thread gets no card");
  assertOff(result, "the later thread");
  assert.equal(later.statuses.at(-1), OFF_STATUS);
});

test("a card closed without an answer is offered again in the next thread", async () => {
  const p = project();
  const first = await startThread(p.worktree());
  assertOff(await answerFirst(first, undefined), "the thread that closed the card");
  assert.equal(p.declined(), undefined, "closing is not a decline");

  const later = await startThread(p.worktree());
  const run = later.send("Fix the login bug.");
  const card = await waitForCard(later);
  assert.deepEqual(card.options, [SETUP_OPTION, CONTINUE_OPTION]);
  card.answer(undefined);
  await run;
});

test("briefed threads and threads without a UI get no setup card", async () => {
  const p = project();
  const briefed = await startThread(p.worktree());
  const brief = await briefed.send("Role: implementer | Effort: medium | Task: Toggle\nBuild it.");
  assert.equal(briefed.cards.length, 0, "a briefed thread gets no card");
  assertOff(brief, "the briefed thread");

  const headless = await startThread(p.worktree(), { hasUI: false });
  const result = await headless.send("Add a dark mode toggle.");
  assert.equal(headless.cards.length, 0, "a thread without a UI gets no card");
  assertOff(result, "the thread without a UI");

  assert.equal(p.declined(), undefined, "nothing is remembered for the project");
  assert.ok(!existsSync(join(p.primary, "openspec")));
});

test("accepting the setup makes the same thread the lead in stage discuss", async () => {
  const p = project();
  const worktree = p.worktree();
  const before = git(p.primary, "rev-parse", "HEAD");
  const thread = await startThread(worktree);
  const result = await answerFirst(thread, SETUP_OPTION);

  const after = git(p.primary, "rev-parse", "HEAD");
  assert.notEqual(after, before, "the primary checkout has a new commit");
  assert.equal(git(p.primary, "rev-parse", "HEAD~1"), before);
  assert.match(
    git(p.primary, "show", "--name-only", "--format=", "HEAD"),
    /openspec\/config\.yaml/,
  );
  assert.equal(git(worktree, "rev-parse", "HEAD"), after, "the worktree is at the setup commit");
  assert.equal(readState(worktree)?.stage, "discuss");
  const system = result.systemPrompt ?? "";
  assert.ok(system.includes(prompt("always")), "the lifecycle rules");
  assert.ok(system.includes(prompt("lead")), "the lead role");
  assert.ok(!system.includes(OFF_HEADING), "no lifecycle-off section");
  assert.deepEqual(thread.entries.at(-1), {
    customType: "lifecycle-role",
    data: { kind: "role", role: "lead" },
  });
  assert.ok(thread.statuses.at(-1)?.startsWith("Stage: Discuss"));
});

test("a worktree with its own work is left alone and the lifecycle starts with the next thread", async () => {
  const cases: [string, (worktree: string) => void][] = [
    ["uncommitted changes", (worktree) => writeFileSync(join(worktree, "draft.txt"), "draft\n")],
    [
      "own commit",
      (worktree) => {
        writeFileSync(join(worktree, "feature.txt"), "feature\n");
        git(worktree, "add", "feature.txt");
        git(worktree, "commit", "-q", "-m", "own work");
      },
    ],
  ];
  for (const [label, work] of cases) {
    const p = project();
    const worktree = p.worktree();
    work(worktree);
    const branch = git(worktree, "rev-parse", "--abbrev-ref", "HEAD");
    const head = git(worktree, "rev-parse", "HEAD");
    const status = git(worktree, "status", "--porcelain");
    const primaryBefore = git(p.primary, "rev-parse", "HEAD");
    const thread = await startThread(worktree);
    const result = await answerFirst(thread, SETUP_OPTION);

    assert.equal(git(p.primary, "rev-parse", "HEAD~1"), primaryBefore, `${label}: committed`);
    assert.ok(existsSync(join(p.primary, "openspec", "config.yaml")), `${label}: set up`);
    assert.equal(git(worktree, "rev-parse", "--abbrev-ref", "HEAD"), branch, `${label}: branch`);
    assert.equal(git(worktree, "rev-parse", "HEAD"), head, `${label}: head`);
    assert.equal(git(worktree, "status", "--porcelain"), status, `${label}: files`);
    assert.ok(!existsSync(join(worktree, "openspec")), `${label}: no OpenSpec in the worktree`);
    assert.equal(readState(worktree), undefined, `${label}: no task state`);
    const system = result.systemPrompt ?? "";
    assert.match(
      system,
      /next thread/i,
      `${label}: told the lifecycle starts with the next thread`,
    );
    assert.ok(!system.includes(prompt("always")), `${label}: no lifecycle rules`);
  }
});

test("a thread started after the setup runs under the lifecycle", async () => {
  const p = project();
  const first = await startThread(p.worktree());
  writeFileSync(join(p.primary, "unrelated.txt"), "x\n");
  await answerFirst(first, SETUP_OPTION);

  const next = await startThread(p.worktree());
  const result = await next.send("Add a dark mode toggle.");
  assert.equal(next.cards.length, 0, "no setup card");
  const system = result.systemPrompt ?? "";
  assert.ok(system.includes(prompt("always")), "the lifecycle rules");
  assert.ok(system.includes(prompt("lead")), "the lead role");
  assert.ok(!system.includes(OFF_HEADING));
  assert.ok(next.statuses.at(-1)?.startsWith("Stage: Discuss"));
});

test("the lifecycle_setup tool sets up a project that declined before", async () => {
  const p = project();
  const first = await startThread(p.worktree());
  await answerFirst(first, CONTINUE_OPTION);
  assert.equal(p.declined(), "declined");
  const before = git(p.primary, "rev-parse", "HEAD");

  const later = await startThread(p.worktree());
  const text = await later.tool("lifecycle_setup");
  assert.equal(later.confirms.length, 1, "the user is asked to confirm");
  assert.equal(git(p.primary, "rev-parse", "HEAD~1"), before, "the setup is committed");
  assert.equal(p.declined(), undefined, "the decline is no longer remembered");
  for (const file of ["openspec/config.yaml", "AGENTS.md", "CLAUDE.md"])
    assert.ok(text.includes(file), `the result names ${file}`);
});

test("the lifecycle_setup tool refuses outside a git repository", async () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-no-git-")));
  const thread = await startThread(folder);
  const text = await thread.tool("lifecycle_setup");
  assert.match(text, /needs a git repository/i);
  assert.deepEqual(readdirSync(folder), []);
  assert.equal(thread.confirms.length, 0);
});

/** A pre-commit hook in the primary checkout that rejects every commit. */
function failingHook(primary: string): void {
  const hook = join(primary, ".git", "hooks", "pre-commit");
  writeFileSync(hook, '#!/bin/sh\necho "hook says no" >&2\nexit 1\n');
  chmodSync(hook, 0o755);
}

const snapshot = (primary: string) => ({
  head: git(primary, "rev-parse", "HEAD"),
  status: git(primary, "status", "--porcelain", "--untracked-files=all"),
});

test("a failed setup holds the run on a recovery card and Retry setup recovers", async () => {
  const p = project();
  writeFileSync(join(p.primary, "AGENTS.md"), "# Untracked\n");
  const worktree = p.worktree();
  const before = git(p.primary, "rev-parse", "HEAD");
  const thread = await startThread(worktree);
  let started = false;
  const run = thread.send("Add a dark mode toggle.").then((result) => {
    started = true;
    return result;
  });
  (await waitForCard(thread)).answer(SETUP_OPTION);
  const card = await waitForCard(thread, 2);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(started, false, "the run has not started");
  assert.equal(
    thread.statuses.at(-1),
    "Lifecycle setup failed: The setup stopped before changing anything: these files have uncommitted changes. Commit or discard them, then run the setup again.",
  );
  assert.deepEqual(card.options, [RETRY_OPTION, CONTINUE_OPTION]);
  assert.match(card.question, /AGENTS\.md/);
  rmSync(join(p.primary, "AGENTS.md"));
  card.answer(RETRY_OPTION);
  const result = await run;
  assert.notEqual(git(p.primary, "rev-parse", "HEAD"), before, "a new setup commit");
  assert.equal(git(p.primary, "rev-parse", "HEAD~1"), before);
  assert.equal(readState(worktree)?.stage, "discuss");
  const system = result.systemPrompt ?? "";
  assert.ok(system.includes(prompt("always")));
  assert.ok(system.includes(prompt("lead")));
  assert.ok(thread.statuses.at(-1)?.startsWith("Stage: Discuss"));
  assert.equal(thread.aborts, 0);
});

test("after a hook rejects the setup commit, Commit without hooks on the recovery card commits it", async () => {
  const p = project();
  failingHook(p.primary);
  const worktree = p.worktree();
  const before = git(p.primary, "rev-parse", "HEAD");
  const thread = await startThread(worktree);
  const run = thread.send("Add a dark mode toggle.");
  (await waitForCard(thread)).answer(SETUP_OPTION);
  const card = await waitForCard(thread, 2);
  assert.deepEqual(card.options, [RETRY_OPTION, SKIP_HOOKS_OPTION, CONTINUE_OPTION]);
  assert.match(card.question, /hook says no/);
  card.answer(SKIP_HOOKS_OPTION);
  await run;
  assert.equal(git(p.primary, "rev-parse", "HEAD~1"), before, "a new setup commit");
  assert.equal(readState(worktree)?.stage, "discuss");
  assert.ok(thread.statuses.at(-1)?.startsWith("Stage: Discuss"));
});

test("closing the recovery card aborts the run, blocks tools and asks again on the next message", async () => {
  const p = project();
  failingHook(p.primary);
  const before = snapshot(p.primary);
  const thread = await startThread(p.worktree());
  const run = thread.send("Add a dark mode toggle.");
  (await waitForCard(thread)).answer(SETUP_OPTION);
  (await waitForCard(thread, 2)).answer(undefined);
  await run;
  assert.equal(thread.aborts, 1);
  assert.match(thread.statuses.at(-1) ?? "", /^Lifecycle setup failed: /);
  for (const name of ["bash", "edit"]) {
    const blocked = await thread.toolCall(name);
    assert.equal(blocked?.block, true, name);
    assert.equal(blocked?.terminate, true, name);
  }
  assert.equal(await thread.toolCall("lifecycle_setup"), undefined);
  assert.deepEqual(snapshot(p.primary), before);
  assert.equal(p.declined(), undefined, "no decline is remembered");

  const second = thread.send("Please go on.");
  const again = await waitForCard(thread, 3);
  assert.equal(again.options[0], RETRY_OPTION);
  assert.match(again.question, /hook says no/);
  again.answer(CONTINUE_OPTION);
  await second;
});

test("Continue without the lifecycle on the recovery card lets the run go on without skipping hooks", async () => {
  const p = project();
  failingHook(p.primary);
  const before = snapshot(p.primary);
  const thread = await startThread(p.worktree());
  const run = thread.send("Add a dark mode toggle.");
  (await waitForCard(thread)).answer(SETUP_OPTION);
  (await waitForCard(thread, 2)).answer(CONTINUE_OPTION);
  const result = await run;
  assert.ok((result.systemPrompt ?? "").includes(OFF_HEADING));
  assert.equal(thread.aborts, 0);
  assert.equal(await thread.toolCall("bash"), undefined);
  assert.equal(thread.statuses.at(-1), OFF_STATUS);
  assert.deepEqual(snapshot(p.primary), before);
  assert.equal(p.declined(), undefined);
});

test("after a hook rejects the setup commit, Commit without hooks in the lifecycle_setup tool commits it", async () => {
  const p = project();
  failingHook(p.primary);
  const before = git(p.primary, "rev-parse", "HEAD");
  const thread = await startThread(p.worktree());
  const run = thread.tool("lifecycle_setup");
  const card = await waitForCard(thread);
  assert.deepEqual(
    thread.confirms,
    ["Set up OpenSpec and the task lifecycle?"],
    "the user confirmed before the recovery card",
  );
  assert.equal(card.options[1], SKIP_HOOKS_OPTION);
  card.answer(SKIP_HOOKS_OPTION);
  const text = await run;
  assert.equal(git(p.primary, "rev-parse", "HEAD~1"), before);
  for (const file of ["openspec/config.yaml", "AGENTS.md", "CLAUDE.md"])
    assert.ok(text.includes(file), `the result names ${file}`);
});

test("a failed lifecycle_setup tells the agent to stop and blocks its tools", async () => {
  for (const hasUI of [false, true]) {
    const p = project();
    failingHook(p.primary);
    const before = snapshot(p.primary);
    const thread = await startThread(p.worktree(), { hasUI });
    const run = thread.tool("lifecycle_setup");
    if (hasUI) (await waitForCard(thread)).answer(undefined);
    const text = await run;
    assert.deepEqual(snapshot(p.primary), before, `hasUI ${hasUI}`);
    assert.match(text, /hook says no/);
    assert.match(text, /Do not work on the user's request/);
    assert.match(text, /lifecycle_setup/);
    const blocked = await thread.toolCall("bash");
    assert.equal(blocked?.block, true);
    assert.equal(blocked?.terminate, true);
    if (!hasUI) {
      assert.equal(thread.cards.length, 0, "no card without a UI");
      const next = await thread.send("next");
      assert.ok((next.systemPrompt ?? "").includes("# Lifecycle setup failed"));
    }
  }
});

test("a failed lifecycle_setup in the primary checkout asks again on the next message", async () => {
  const p = project();
  failingHook(p.primary);
  const thread = await startThread(p.primary);
  const tool = thread.tool("lifecycle_setup");
  (await waitForCard(thread)).answer(undefined);
  await tool;
  const run = thread.send("Go on.");
  const card = await waitForCard(thread, 2);
  assert.match(card.question, /^Lifecycle setup failed/);
  card.answer(undefined);
  await run;
  assert.equal(thread.aborts, 1);
  const blocked = await thread.toolCall("bash");
  assert.equal(blocked?.block, true);
  assert.equal(blocked?.terminate, true);
});

test("a setup that throws shows the recovery card and blocks tools", async () => {
  const p = project();
  mkdirSync(join(p.primary, "AGENTS.md"));
  writeFileSync(join(p.primary, "AGENTS.md", "keep.txt"), "x\n");
  git(p.primary, "add", ".");
  git(p.primary, "commit", "-q", "-m", "folder");
  const thread = await startThread(p.worktree());
  const run = thread.send("Add a dark mode toggle.");
  (await waitForCard(thread)).answer(SETUP_OPTION);
  const card = await waitForCard(thread, 2);
  assert.match(card.question, /EISDIR/);
  card.answer(undefined);
  await run;
  assert.equal(thread.aborts, 1);
  assert.equal((await thread.toolCall("bash"))?.block, true);
});

test("a lifecycle_setup recovery that ends clears the failed status", async () => {
  const cases: [string, boolean, string, string | undefined][] = [
    ["primary, opt out", true, CONTINUE_OPTION, undefined],
    ["primary, skip hooks", true, SKIP_HOOKS_OPTION, undefined],
    ["worktree, opt out", false, CONTINUE_OPTION, OFF_STATUS],
  ];
  for (const [label, inPrimary, answer, status] of cases) {
    const p = project();
    failingHook(p.primary);
    const thread = await startThread(inPrimary ? p.primary : p.worktree());
    const tool = thread.tool("lifecycle_setup");
    (await waitForCard(thread)).answer(answer);
    await tool;
    assert.equal(thread.statuses.at(-1), status, label);
    if (label !== "primary, opt out") continue;
    assert.equal(await thread.toolCall("bash"), undefined);
    const cards = thread.cards.length;
    const seen = thread.statuses.length;
    await thread.send("Go on.");
    assert.equal(thread.cards.length, cards, "no new card");
    assert.ok(
      !thread.statuses.slice(seen).some((s) => s?.startsWith("Lifecycle setup failed")),
      "status cleared",
    );
  }
});

test("a dismissed recovery in an active worktree keeps the failed status", async () => {
  const p = project();
  const thread = await startThread(p.worktree());
  await answerFirst(thread, SETUP_OPTION);
  assert.ok(thread.statuses.at(-1)?.startsWith("Stage: Discuss"));
  writeFileSync(
    join(p.primary, "AGENTS.md"),
    `${readFileSync(join(p.primary, "AGENTS.md"), "utf8")}\nmore\n`,
  );
  const tool = thread.tool("lifecycle_setup");
  (await waitForCard(thread, 2)).answer(undefined);
  await tool;
  const run = thread.send("Go on.");
  (await waitForCard(thread, 3)).answer(undefined);
  await run;
  assert.equal(thread.aborts, 1);
  const blocked = await thread.toolCall("bash");
  assert.equal(blocked?.block, true);
  assert.equal(blocked?.terminate, true);
  assert.match(thread.statuses.at(-1) ?? "", /^Lifecycle setup failed: /);
});
